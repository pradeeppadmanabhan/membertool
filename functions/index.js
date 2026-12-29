/**
 * Import function triggers from their respective submodules:
 *
 * const {onCall} = require("firebase-functions/v2/https");
 * const {onDocumentWritten} = require("firebase-functions/v2/firestore");
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

// const {onRequest} = require("firebase-functions/v2/https");
// const logger = require("firebase-functions/logger");

// Create and deploy your first functions
// https://firebase.google.com/docs/functions/get-started
const dotenv = require("dotenv");

const functions = require("firebase-functions");
const admin = require("firebase-admin");
const express = require("express");
const cors = require("cors");
const Razorpay = require("razorpay");
const {
  createHonoraryMember,
  requireHonoraryInviteDetails,
} = require("./honoraryMembership");
const { linkMemberToAuthenticatedUser } = require("./memberLinking");
const { generateMemberID } = require("./memberIdGeneration");
const { authorizeAdmin } = require("./adminAuthorization");

// Load the appropriate .env file based on NODE_ENV
const envFile =
  process.env.NODE_ENV === "production"
    ? ".env.production"
    : ".env.development";
dotenv.config({ path: envFile });

const databaseURL = process.env.REACT_APP_DATABASE_URL;

if (admin.apps.length === 0) {
  if (databaseURL) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      databaseURL,
    });
  } else {
    admin.initializeApp();
  }
}

console.log("Environment:", process.env.NODE_ENV);

const getDatabase = () => admin.database();
const app = express();
app.use(express.json());

//Dynamic CORS configuration
const corsOptions = {
  origin: (origin, callback) => {
    const allowedOrigins = [
      "http://localhost:3000", // local development
      "http://192.168.1.28:3000", //local development on network
      "https://kmaindia.org", // production domain
      "https://members.kmaindia.org", //subdomain for members
    ];

    //Allow wildcard subdomains for vercel.app
    const isVercelOrigin = origin && origin.endsWith(".vercel.app");

    if (allowedOrigins.includes(origin) || isVercelOrigin) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));

app.options("*", (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.sendStatus(204).send("");
});

const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;

const getRazorpay = () => {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    throw new Error("Razorpay credentials are not configured");
  }
  return new Razorpay({
    key_id: RAZORPAY_KEY_ID,
    key_secret: RAZORPAY_KEY_SECRET,
    headers: {
      "X-Razorpay-Account": "your-account-id",
    },
  });
};

//Middleware for Firebase Authentication (used in protected routes)
const authenticateUser = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      console.log("Unauthorized request");
      return res.status(403).json({ error: "Unauthorized request" });
    }

    const idToken = authHeader.split("Bearer ")[1];

    const decodedToken = await admin.auth().verifyIdToken(idToken);

    if (!decodedToken) {
      console.log("Unauthorized");
      return res.status(403).json({ error: "Unauthorized" });
    }

    req.user = decodedToken; // Attach decoded user data to request
    next();
  } catch (error) {
    console.error("Authentication error:", error);
    return res.status(403).json({ error: "Invalid or expired token" });
  }
};

const authorizeHonoraryProfileInvite = (req, res, next) => {
  const { currentMembershipType, inviteDetails } = req.body || {};
  if (currentMembershipType === "Honorary" && inviteDetails) {
    return authorizeAdmin(req, res, next);
  }
  next();
};

// ✅ Route: Create Razorpay Order
app.post("/createRazorpayOrder", async (req, res) => {
  try {
    const { amount, currency } = req.body;
    if (!amount || !currency) {
      return res
        .status(400)
        .json({ error: "Amount and Currency are required" });
    }

    const options = {
      amount: amount,
      currency: currency || "INR",
      payment_capture: 1,
    };

    const order = await getRazorpay().orders.create(options);
    res.status(200).json(order);
  } catch (error) {
    console.error("Error creating order:", error);
    res.status(500).send("Error creating order: " + error.message);
  }
});

// ✅ Route: Generate Member ID (Protected)
app.post(
  "/generateMemberID",
  authenticateUser,
  authorizeHonoraryProfileInvite,
  async (req, res) => {
    try {
      const { currentMembershipType, inviteDetails } = req.body || {};
      if (!currentMembershipType) {
        return res.status(400).json({ error: "Membership type is required" });
      }

      requireHonoraryInviteDetails(currentMembershipType, inviteDetails);
      if (currentMembershipType === "Honorary") {
        const result = await createHonoraryMember(getDatabase(), inviteDetails);
        return res.status(result.created ? 201 : 200).json(result);
      }

      const memberId = await generateMemberID(
        getDatabase(),
        currentMembershipType,
      );

      console.log("Generated Member ID:", memberId);

      res.set("Access-Control-Allow-Origin", "*");
      res.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
      res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");

      res.status(200).json({ memberId });
    } catch (error) {
      console.error("Error generating Member ID:", error);
      res
        .status(error.statusCode || 500)
        .json({ error: error.message || "Internal Server Error" });
    }
  },
);

app.post("/linkExistingMember", authenticateUser, async (req, res) => {
  try {
    const result = await linkMemberToAuthenticatedUser(
      getDatabase(),
      req.user,
    );
    res.status(200).json(result);
  } catch (error) {
    console.error("Error linking member profile:", error);
    res
      .status(error.statusCode || 500)
      .json({ error: error.message || "Failed to link member profile" });
  }
});

// ✅ Route: Log to Cloud (Protected)
app.post("/logToCloud", async (req, res) => {
  try {
    const { logData } = req.body;
    if (!logData) {
      return res.status(400).json({ error: "logData is required" });
    }
    console.log("Received log data:", logData);

    res.status(200).json({ message: "Log received successfully", logData });
  } catch (error) {
    console.error("Error logging to cloud:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// ✅ Export Unified Express App as Firebase Function
exports.api = functions.https.onRequest(app);
