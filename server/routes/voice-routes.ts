import { type Express, Request, Response } from "express";
import {
  handleIncoming,
  handleProcess,
  handleConfirm,
  handleRecordingCallback,
  handleStatusCallback,
  handleMenu,
  handleMessageReply,
  handleMessageReplyConfirm,
  handleMessageReplySave,
  handleMessageNext,
  handleMenuReturn,
  handleStillThere,
  handleStillThereResponse,
  handleDemoOffer,
  handleDemoProcess,
  handleDemoConfirm,
} from "../voice/orchestrator";
import { getAWSStorageService } from "../aws-s3";

export function registerVoiceRoutes(app: Express) {
  console.log("📞 Registering voice routes");

  app.post("/api/voice/twilio", async (req: Request, res: Response) => {
    try {
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const baseUrl = `${proto}://${req.get("host")}`;
      const twiml = await handleIncoming(req.body, baseUrl);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice webhook error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/process", async (req: Request, res: Response) => {
    try {
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const baseUrl = `${proto}://${req.get("host")}`;
      const twiml = await handleProcess(req.body, baseUrl);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice process error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/confirm", async (req: Request, res: Response) => {
    try {
      const twiml = await handleConfirm(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice confirm error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/menu", async (req: Request, res: Response) => {
    try {
      const twiml = await handleMenu(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice menu error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/message-reply", async (req: Request, res: Response) => {
    try {
      const twiml = await handleMessageReply(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice message reply error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/message-reply-confirm", async (req: Request, res: Response) => {
    try {
      const twiml = await handleMessageReplyConfirm(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice message reply confirm error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/message-reply-save", async (req: Request, res: Response) => {
    try {
      const twiml = await handleMessageReplySave(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice message reply save error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/message-next", async (req: Request, res: Response) => {
    try {
      const twiml = await handleMessageNext(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice message next error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/menu-return", async (req: Request, res: Response) => {
    try {
      const twiml = await handleMenuReturn(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice menu return error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/demo-offer", async (req: Request, res: Response) => {
    try {
      const twiml = await handleDemoOffer(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice demo-offer error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/demo-process", async (req: Request, res: Response) => {
    try {
      const twiml = await handleDemoProcess(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice demo-process error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/demo-confirm", async (req: Request, res: Response) => {
    try {
      const twiml = await handleDemoConfirm(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice demo-confirm error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/still-there", async (req: Request, res: Response) => {
    try {
      const twiml = handleStillThere(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice still-there error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/still-there-response", async (req: Request, res: Response) => {
    try {
      const twiml = await handleStillThereResponse(req.body);
      res.type("text/xml");
      res.send(twiml);
    } catch (error: any) {
      console.error("📞 Voice still-there response error:", error.message);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, an error occurred.</Say></Response>`);
    }
  });

  app.post("/api/voice/twilio/recording", async (req: Request, res: Response) => {
    try {
      await handleRecordingCallback(req.body);
      res.sendStatus(200);
    } catch (error: any) {
      console.error("📞 Recording callback error:", error.message);
      res.sendStatus(500);
    }
  });

  app.post("/api/voice/twilio/status", async (req: Request, res: Response) => {
    try {
      await handleStatusCallback(req.body);
      res.sendStatus(200);
    } catch (error: any) {
      console.error("📞 Status callback error:", error.message);
      res.sendStatus(500);
    }
  });

  app.get("/api/voice/recording-playback", async (req: Request, res: Response) => {
    try {
      if (!req.session?.userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { url } = req.query;
      if (!url || typeof url !== "string") {
        return res.status(400).json({ error: "Missing url parameter" });
      }

      if (url.startsWith("s3://")) {
        const s3Key = url.replace("s3://", "");
        if (!s3Key.startsWith("voice-recordings/")) {
          return res.status(400).json({ error: "Invalid recording path" });
        }
        const s3Service = getAWSStorageService();
        if (!s3Service) {
          return res.status(503).json({ error: "Storage service not available" });
        }
        const signedUrl = await s3Service.getSignedViewUrl(s3Key, 3600);
        return res.json({ playbackUrl: signedUrl });
      }

      if (url.startsWith("https://api.twilio.com")) {
        const accountSid = process.env.TWILIO_ACCOUNT_SID;
        const authToken = process.env.TWILIO_AUTH_TOKEN;
        if (!accountSid || !authToken) {
          return res.status(503).json({ error: "Twilio credentials not configured" });
        }
        const urlPattern = /^https:\/\/api\.twilio\.com\/2010-04-01\/Accounts\/[A-Za-z0-9]+\/Recordings\/[A-Za-z0-9]+/;
        if (!urlPattern.test(url)) {
          return res.status(400).json({ error: "Invalid Twilio recording URL" });
        }
        const fetchUrl = url.endsWith(".mp3") ? url : `${url}.mp3`;
        const response = await fetch(fetchUrl, {
          headers: {
            Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
          },
        });
        if (!response.ok) {
          return res.status(502).json({ error: "Failed to fetch recording from provider" });
        }
        const contentType = response.headers.get("content-type") || "audio/mpeg";
        res.setHeader("Content-Type", contentType);
        res.setHeader("Cache-Control", "private, max-age=3600");
        const arrayBuffer = await response.arrayBuffer();
        return res.send(Buffer.from(arrayBuffer));
      }

      return res.status(400).json({ error: "Unsupported recording URL format" });
    } catch (error: any) {
      console.error("📞 Recording playback error:", error.message);
      res.status(500).json({ error: "Failed to get recording" });
    }
  });

  app.get("/api/voice/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      provider: "twilio",
      voice: "Google.en-US-Neural2-F",
      phase: 1,
    });
  });
}
