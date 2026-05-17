import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import Stripe from 'stripe';

dotenv.config();

const app = express();
const PORT = 3000;

// Initialize Stripe (Lazy initialization or guarded)
let stripe: Stripe | null = null;
const getStripe = () => {
  if (!stripe && process.env.STRIPE_SECRET_KEY) {
    stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return stripe;
};

// Initialize Gemini Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

app.use(express.json({ limit: '10mb' }));

// Stripe Checkout Session API
app.post("/api/create-checkout-session", async (req, res) => {
  try {
    const s = getStripe();
    if (!s) {
      return res.status(500).json({ error: "Payments not configured" });
    }

    const { userId, email } = req.body;
    if (!userId || !email) {
      return res.status(400).json({ error: "Missing identity info" });
    }

    const session = await s.checkout.sessions.create({
      line_items: [
        {
          price: process.env.STRIPE_PRICE_ID,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      payment_method_types: ['card'], // Add more if supported by the Stripe account setup
      success_url: `${process.env.APP_URL}?success=true`,
      cancel_url: `${process.env.APP_URL}?canceled=true`,
      customer_email: email,
      client_reference_id: userId,
    });

    res.json({ url: session.url });
  } catch (error) {
    console.error("Stripe Session Error:", error);
    res.status(500).json({ error: "Failed to start checkout" });
  }
});

// Gemini Analysis API
app.post("/api/analyze-meal", async (req, res) => {
  try {
    const { imageBase64 } = req.body;

    if (!imageBase64) {
      return res.status(400).json({ error: "Image data is required" });
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          inlineData: {
            mimeType: "image/jpeg",
            data: imageBase64.replace(/^data:image\/\w+;base64,/, ""),
          },
        },
        {
          text: "Analyze this meal photo and provide an estimate for calories, protein (g), carbs (g), and fat (g). Also provide a brief, appetizing description of what's in the photo. Be as accurate as possible for the portion sizes shown.",
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            calories: { type: Type.NUMBER },
            protein: { type: Type.NUMBER },
            carbs: { type: Type.NUMBER },
            fat: { type: Type.NUMBER },
            description: { type: Type.STRING },
          },
          required: ["calories", "protein", "carbs", "fat", "description"],
        },
      },
    });

    const analysis = JSON.parse(response.text);
    res.json(analysis);
  } catch (error) {
    console.error("Gemini Analysis Error:", error);
    res.status(500).json({ error: "Failed to analyze image" });
  }
});

async function startServer() {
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
