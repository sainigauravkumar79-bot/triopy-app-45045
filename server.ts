import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import Razorpay from "razorpay";
import * as admin from "firebase-admin";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

import firebaseConfig from "./firebase-applet-config.json";

dotenv.config();

let firestoreDb: ReturnType<typeof getFirestore> | null = null;

function getAdminDb() {
  if (!firestoreDb) {
    try {
      if ((admin as any).apps.length === 0) {
        admin.initializeApp({
          projectId: firebaseConfig.projectId,
        });
      }
      firestoreDb = getFirestore(firebaseConfig.firestoreDatabaseId);
    } catch (error) {
      console.error("Failed to initialize Firebase Admin SDK:", error);
      throw error;
    }
  }
  return firestoreDb;
}

const getRazorpayInstance = async () => {
  const db = getAdminDb();
  const configSnap = await db.collection('config').doc('payment').get();
  const config = configSnap.data();
  if (!config) throw new Error('Razorpay configuration not found');
  return new Razorpay({
    key_id: config.keyId,
    key_secret: config.keySecret,
  });
};

let aiInstance: GoogleGenAI | null = null;
function getAI() {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is required");
    }
    aiInstance = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiInstance;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API routes
  app.post("/api/create-order", async (req, res) => {
    try {
      const razorpay = await getRazorpayInstance();
      const { amount, currency } = req.body;
      const order = await razorpay.orders.create({
        amount: amount * 100, // paise
        currency: currency,
        receipt: "receipt_" + Date.now(),
      });
      res.json(order);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to create order" });
    }
  });

  app.post("/api/verify-payment", async (req, res) => {
    try {
      const { userId, subscriptionType } = req.body;
      
      const db = getAdminDb();
      const subRef = db.collection('users').doc(userId).collection('subscription').doc('status');
      
      let durationDays = 30; // Default monthly
      if (subscriptionType.includes('yearly')) {
        durationDays = 365;
      }
      
      await subRef.set({
        isPremium: true,
        subscriptionType: subscriptionType,
        subscriptionEndDate: Timestamp.fromDate(new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000))
      }, { merge: true });
      
      res.json({ success: true });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to verify payment" });
    }
  });

  app.get("/api/quote", async (req, res) => {
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: "Provide a short, inspirational, health/fitness or study related quote for today.",
      });
      res.json({ quote: response.text });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to fetch quote" });
    }
  });

  app.post("/api/suggest-schedule", async (req, res) => {
    try {
      const { journalEntries } = req.body;
      const prompt = `Analyze the following daily journal notes and suggest an optimized daily schedule for fitness and study tasks:\n\n${journalEntries.map((e: any) => `- ${e.note}`).join('\n')}`;
      
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
      });
      res.json({ schedule: response.text });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to generate schedule" });
    }
  });

  app.post("/api/generate-weekly-summary", async (req, res) => {
    try {
      const { stats, goals, quests } = req.body;
      const prompt = `Generate a friendly, encouraging weekly summary email based on the following user data:
      - Total XP: ${stats.totalXP}
      - Goals: ${JSON.stringify(goals)}
      - Quests completed this week: ${quests.length}
      
      Format the email to be engaging and motivating.`;
      
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
      });
      res.json({ summary: response.text });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to generate summary" });
    }
  });

  app.post("/api/food-recognition", async (req, res) => {
    try {
      const { image } = req.body;
      const ai = getAI();
      const base64Data = image.replace(/^data:image\/\w+;base64,/, "");
      
      const prompt = `Analyze this image of food and identify the dishes.
      Estimate the nutritional values:
      - Calories (kcal)
      - Protein (g)
      - Carbs (g)
      - Fat (g)
      - Fiber (g)
      - Sugar (g)
      Provide your confidence score (0 to 1).
      Format your response STRICTLY as a JSON object of this structure:
      {
        "name": "Identified Food Name",
        "calories": 350,
        "protein": 12,
        "carbs": 45,
        "fat": 10,
        "fiber": 4,
        "sugar": 8,
        "confidence": 0.92
      }`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: [
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Data
            }
          },
          prompt
        ],
        config: {
          responseMimeType: "application/json"
        }
      });

      res.json(JSON.parse(response.text || "{}"));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to process food recognition" });
    }
  });

  app.post("/api/notes-scanner", async (req, res) => {
    try {
      const { image } = req.body;
      const ai = getAI();
      const base64Data = image.replace(/^data:image\/\w+;base64,/, "");

      const prompt = `Extract all text and key concepts from these handwritten or printed notes.
      Return a structured markdown text. Be precise and capture formulas, lists, or headers cleanly.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: [
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Data
            }
          },
          prompt
        ]
      });

      res.json({ text: response.text });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to scan notes" });
    }
  });

  app.post("/api/homework-ai", async (req, res) => {
    try {
      const { image, questionText } = req.body;
      const ai = getAI();
      
      let contents: any[] = [];
      if (image) {
        const base64Data = image.replace(/^data:image\/\w+;base64,/, "");
        contents.push({
          inlineData: {
            mimeType: "image/jpeg",
            data: base64Data
          }
        });
      }

      const prompt = `Analyze this question: "${questionText || 'Look at the image question'}"
      Provide:
      1. A detailed step-by-step explanation.
      2. The final answer.
      3. Three practice questions with similar concept to reinforce learning.
      
      Format the output in a structured, friendly markdown format.`;
      contents.push(prompt);

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents
      });

      res.json({ explanation: response.text });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to solve homework question" });
    }
  });

  app.post("/api/body-measurement", async (req, res) => {
    try {
      const { height, weight, gender, age, image } = req.body;
      const ai = getAI();

      let contents: any[] = [];
      if (image) {
        const base64Data = image.replace(/^data:image\/\w+;base64,/, "");
        contents.push({
          inlineData: {
            mimeType: "image/jpeg",
            data: base64Data
          }
        });
      }

      const prompt = `Analyze this person's body shape and proportions (height: ${height} cm, weight: ${weight} kg, gender: ${gender}, age: ${age}).
      Estimate the following measurements (in cm) and parameters:
      - Waist circumference
      - Chest circumference
      - Shoulder width
      - Hip circumference
      - Estimated body fat (%)
      - BMI
      
      Format your response strictly as a JSON object:
      {
        "waist": 82,
        "chest": 98,
        "shoulder": 44,
        "hip": 96,
        "bodyFat": 18.5,
        "bmi": 22.4,
        "tips": "Your BMI is in the healthy range. Continue with standard resistance training."
      }`;
      contents.push(prompt);

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents,
        config: {
          responseMimeType: "application/json"
        }
      });

      res.json(JSON.parse(response.text || "{}"));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to estimate body measurements" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
