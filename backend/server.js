const express = require("express");
const cors = require("cors");
const https = require("https");
const fs = require("fs");
const { Server } = require("socket.io");

const pool = require("./db");

const app = express();

app.use(cors());
app.use(express.json());

/* =========================================================
   HTTPS SERVER
========================================================= */

const httpsServer = https.createServer(
  {
    key: fs.readFileSync("./192.168.29.227+2-key.pem"),
    cert: fs.readFileSync("./192.168.29.227+2.pem"),
  },
  app
);

/* =========================================================
   SOCKET.IO
========================================================= */

const io = new Server(httpsServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

/* =========================================================
   BASIC ROUTE
========================================================= */

app.get("/", (req, res) => {
  res.send("AI Proctoring HTTPS Backend is running!");
});

/* =========================================================
   DATABASE TEST ROUTE
========================================================= */

app.get("/api/test-db", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT 1 AS connected");

    res.json({
      success: true,
      message: "Database connected successfully",
      data: rows,
    });
  } catch (error) {
    console.error("Database test error:", error);

    res.status(500).json({
      success: false,
      message: "Database connection failed",
    });
  }
});

/* =========================================================
   SAVE PROCTORING EVENT
========================================================= */

app.post("/api/events", async (req, res) => {
  try {
    const {
      sessionId,
      eventType,
      message,
      severity,
      faceCount,
    } = req.body;

    if (
      !sessionId ||
      !eventType ||
      !message ||
      !severity
    ) {
      return res.status(400).json({
        success: false,
        message: "Required event data is missing",
      });
    }

    const [result] = await pool.query(
      `
      INSERT INTO proctoring_events
      (
        session_id,
        event_type,
        message,
        severity,
        face_count
      )
      VALUES (?, ?, ?, ?, ?)
      `,
      [
        sessionId,
        eventType,
        message,
        severity,
        faceCount || 0,
      ]
    );

    console.log(
      `📝 Event saved: ${eventType} | Session: ${sessionId}`
    );

    res.status(201).json({
      success: true,
      message: "Proctoring event saved successfully",
      eventId: result.insertId,
    });
  } catch (error) {
    console.error(
      "❌ Event save error:",
      error.message
    );

    res.status(500).json({
      success: false,
      message: "Failed to save proctoring event",
    });
  }
});

/* =========================================================
   GET EVENTS FOR A SESSION
========================================================= */

app.get(
  "/api/events/:sessionId",
  async (req, res) => {
    try {
      const { sessionId } = req.params;

      const [events] = await pool.query(
        `
        SELECT
          id,
          session_id,
          event_type,
          message,
          severity,
          face_count,
          created_at
        FROM proctoring_events
        WHERE session_id = ?
        ORDER BY created_at DESC
        `,
        [sessionId]
      );

      res.json({
        success: true,
        events,
      });
    } catch (error) {
      console.error(
        "❌ Event fetch error:",
        error.message
      );

      res.status(500).json({
        success: false,
        message: "Failed to fetch events",
      });
    }
  }
);

/* =========================================================
   SOCKET.IO — WEBRTC SIGNALING
========================================================= */

io.on("connection", (socket) => {
  console.log(
    "Device connected:",
    socket.id
  );

  socket.on(
    "join-session",
    (sessionId) => {
      socket.join(sessionId);

      console.log(
        `${socket.id} joined session: ${sessionId}`
      );

      socket
        .to(sessionId)
        .emit("peer-joined");
    }
  );

  socket.on(
    "offer",
    ({ sessionId, offer }) => {
      console.log(
        "Offer received for:",
        sessionId
      );

      socket
        .to(sessionId)
        .emit("offer", offer);
    }
  );

  socket.on(
    "answer",
    ({ sessionId, answer }) => {
      console.log(
        "Answer received for:",
        sessionId
      );

      socket
        .to(sessionId)
        .emit("answer", answer);
    }
  );

  socket.on(
    "ice-candidate",
    ({ sessionId, candidate }) => {
      socket
        .to(sessionId)
        .emit(
          "ice-candidate",
          candidate
        );
    }
  );

  socket.on("disconnect", () => {
    console.log(
      "Device disconnected:",
      socket.id
    );
  });
});

/* =========================================================
   START SERVER
========================================================= */

const PORT = 5000;

httpsServer.listen(
  PORT,
  "0.0.0.0",
  () => {
    console.log(
      `HTTPS Server running on https://192.168.29.227:${PORT}`
    );
  }
);