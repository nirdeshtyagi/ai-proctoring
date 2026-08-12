import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import SessionQR from "./components/SessionQR";
import FaceDetection from "./components/FaceDetection";

/* =========================================================
   BACKEND
========================================================= */

const API_BASE = "https://192.168.29.227:5000/api";

/* =========================================================
   LAPTOP CAMERA
========================================================= */

function CameraFeed({ onStatusChange, onDetection }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [cameraError, setCameraError] = useState("");
  const [isCameraOn, setIsCameraOn] = useState(false);

  const startCamera = async () => {
    try {
      setCameraError("");

      const stream =
        await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      setIsCameraOn(true);
      onStatusChange(true);
    } catch (error) {
      console.error(error);

      setCameraError(
        "Camera access denied or unavailable."
      );

      setIsCameraOn(false);
      onStatusChange(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current
        .getTracks()
        .forEach((track) => track.stop());

      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setIsCameraOn(false);
    onStatusChange(false);
  };

  useEffect(() => {
    startCamera();

    return () => {
      if (streamRef.current) {
        streamRef.current
          .getTracks()
          .forEach((track) => track.stop());
      }
    };
  }, []);

  return (
    <div>
      <div className="relative aspect-video bg-black">
        {cameraError ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-red-400">
            {cameraError}
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover"
          />
        )}

        {isCameraOn && (
          <FaceDetection
            videoRef={videoRef}
            onDetection={onDetection}
          />
        )}

        {isCameraOn && (
          <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/70 px-3 py-2 text-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            LIVE
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              isCameraOn
                ? "bg-green-400"
                : "bg-red-400"
            }`}
          />

          <span className="text-sm text-slate-400">
            {isCameraOn
              ? "Camera Active"
              : "Camera Off"}
          </span>
        </div>

        {isCameraOn ? (
          <button
            onClick={stopCamera}
            className="rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-400"
          >
            Stop Camera
          </button>
        ) : (
          <button
            onClick={startCamera}
            className="rounded-lg bg-green-500/10 px-4 py-2 text-sm text-green-400"
          >
            Start Camera
          </button>
        )}
      </div>
    </div>
  );
}

/* =========================================================
   PHONE CAMERA
========================================================= */

function PhoneCamera() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const peerRef = useRef(null);
  const socketRef = useRef(null);
  const pendingCandidatesRef = useRef([]);

  const [cameraError, setCameraError] = useState("");
  const [cameraActive, setCameraActive] =
    useState(false);

  const [connectionStatus, setConnectionStatus] =
    useState("Waiting for laptop...");

  const [phoneAiActive, setPhoneAiActive] =
    useState(false);

  const params = new URLSearchParams(
    window.location.search
  );

  const sessionId = params.get("session");

  const startCamera = async () => {
    try {
      setCameraError("");

      const stream =
        await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: {
              ideal: "environment",
            },
          },
          audio: false,
        });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      setCameraActive(true);

      connectToSession(stream);
    } catch (error) {
      console.error(error);

      setCameraError(
        "Camera access denied or unavailable. Please allow camera permission."
      );
    }
  };

  const connectToSession = (stream) => {
    if (!sessionId) {
      setConnectionStatus("No session ID found.");
      return;
    }

    const socket = io("https://192.168.29.227:5000", {
      transports: ["websocket"],
      secure: true,
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      console.log(
        "Phone connected to signaling server"
      );

      socket.emit("join-session", sessionId);

      setConnectionStatus(
        "Connected. Waiting for laptop..."
      );
    });

    socket.on("offer", async (offer) => {
      try {
        console.log("Offer received on phone");

        const peer =
          new RTCPeerConnection({
            iceServers: [
              {
                urls:
                  "stun:stun.l.google.com:19302",
              },
            ],
          });

        peerRef.current = peer;

        stream.getTracks().forEach((track) => {
          peer.addTrack(track, stream);
        });

        peer.onicecandidate = (event) => {
          if (event.candidate) {
            socket.emit("ice-candidate", {
              sessionId,
              candidate: event.candidate,
            });
          }
        };

        peer.onconnectionstatechange = () => {
          console.log(
            "Phone WebRTC state:",
            peer.connectionState
          );

          if (
            peer.connectionState === "connected"
          ) {
            setConnectionStatus(
              "Phone connected to laptop."
            );
          }

          if (
            peer.connectionState === "disconnected" ||
            peer.connectionState === "failed"
          ) {
            setConnectionStatus(
              "Laptop disconnected."
            );
          }
        };

        await peer.setRemoteDescription(
          new RTCSessionDescription(offer)
        );

        for (
          const candidate of
          pendingCandidatesRef.current
        ) {
          await peer.addIceCandidate(
            new RTCIceCandidate(candidate)
          );
        }

        pendingCandidatesRef.current = [];

        const answer =
          await peer.createAnswer();

        await peer.setLocalDescription(answer);

        socket.emit("answer", {
          sessionId,
          answer,
        });

        setConnectionStatus(
          "Connecting to laptop..."
        );
      } catch (error) {
        console.error(
          "Phone WebRTC error:",
          error
        );

        setConnectionStatus(
          "WebRTC connection failed."
        );
      }
    });

    socket.on(
      "ice-candidate",
      async (candidate) => {
        try {
          if (!peerRef.current) {
            pendingCandidatesRef.current.push(
              candidate
            );
            return;
          }

          if (
            !peerRef.current.remoteDescription
          ) {
            pendingCandidatesRef.current.push(
              candidate
            );
            return;
          }

          await peerRef.current.addIceCandidate(
            new RTCIceCandidate(candidate)
          );
        } catch (error) {
          console.error(
            "Phone ICE error:",
            error
          );
        }
      }
    );

    socket.on("disconnect", () => {
      setConnectionStatus(
        "Signaling server disconnected."
      );
    });
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current
        .getTracks()
        .forEach((track) => track.stop());

      streamRef.current = null;
    }

    if (peerRef.current) {
      peerRef.current.close();
      peerRef.current = null;
    }

    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    pendingCandidatesRef.current = [];

    setCameraActive(false);
    setConnectionStatus("Camera stopped.");
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current
          .getTracks()
          .forEach((track) => track.stop());
      }

      if (peerRef.current) {
        peerRef.current.close();
      }

      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-white">

      <header className="border-b border-slate-800 bg-slate-900 px-5 py-4">
        <h1 className="text-xl font-bold">
          AI Proctoring
        </h1>

        <p className="text-sm text-slate-400">
          Secondary Camera
        </p>
      </header>

      <main className="p-5">

        <div className="mb-5 rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">
            Connected Session
          </p>

          <p className="mt-1 font-mono text-sm text-white">
            {sessionId || "No Session ID"}
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-black">

          <div className="relative aspect-[9/16] max-h-[70vh]">

            {cameraError ? (
              <div className="flex h-full items-center justify-center p-6 text-center text-red-400">
                {cameraError}
              </div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />
            )}

            {cameraActive && (
              <FaceDetection
                videoRef={videoRef}
                onDetection={(detection) => {
                  setPhoneAiActive(true);

                  if (socketRef.current?.connected) {
                    socketRef.current.emit("phone-detection", {
                      sessionId,
                      detection,
                    });
                  }
                }}
              />
            )}

            {cameraActive && (
              <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/70 px-3 py-2 text-sm">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                LIVE
              </div>
            )}

          </div>
        </div>

        <div className="mt-5 rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">
            Connection Status
          </p>

          <p className="mt-1 text-sm text-white">
            {connectionStatus}
          </p>

          <p className={`mt-2 text-sm ${
            phoneAiActive
              ? "text-green-400"
              : "text-slate-500"
          }`}>
            {phoneAiActive
              ? "AI monitoring active"
              : "AI monitoring waiting"}
          </p>
        </div>

        <div className="mt-5">
          {cameraActive ? (
            <button
              onClick={stopCamera}
              className="w-full rounded-lg bg-red-500/10 px-4 py-3 text-red-400"
            >
              Stop Camera
            </button>
          ) : (
            <button
              onClick={startCamera}
              className="w-full rounded-lg bg-green-500/10 px-4 py-3 text-green-400"
            >
              Start Camera
            </button>
          )}
        </div>

      </main>
    </div>
  );
}

/* =========================================================
   LAPTOP DASHBOARD
========================================================= */

function Dashboard() {
  const [cameraConnected, setCameraConnected] =
    useState(false);

  const [phoneConnected, setPhoneConnected] =
    useState(false);

  const [faceCount, setFaceCount] =
    useState(0);

  const [phoneFaceCount, setPhoneFaceCount] =
    useState(0);

  const [suspicionScore, setSuspicionScore] =
    useState(0);

  const [riskLevel, setRiskLevel] =
    useState("LOW");

  const [violationCount, setViolationCount] =
    useState(0);

  const [detectionMessage, setDetectionMessage] =
    useState("Waiting for AI...");

  const [events, setEvents] = useState([]);

  const phoneVideoRef = useRef(null);
  const peerRef = useRef(null);
  const socketRef = useRef(null);
  const pendingCandidatesRef =
    useRef([]);

  const lastEventRef = useRef({});
  const lastPhoneEventRef = useRef({});

  const [sessionId] = useState(() => {
  const savedSession =
    localStorage.getItem("proctoringSessionId");

  if (savedSession) {
    return savedSession;
  }

  const newSession =
    `SESSION-${Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase()}`;

  localStorage.setItem(
    "proctoringSessionId",
    newSession
  );

  return newSession;
});

  useEffect(() => {
    if (suspicionScore >= 121) {
      setRiskLevel("CRITICAL");
    } else if (suspicionScore >= 91) {
      setRiskLevel("HIGH");
    } else if (suspicionScore >= 61) {
      setRiskLevel("MEDIUM");
    } else {
      setRiskLevel("LOW");
    }
  }, [suspicionScore]);

  /* =====================================================
     LOAD EVENTS FROM DATABASE
  ===================================================== */

  useEffect(() => {
    const loadEvents = async () => {
      try {
        const response = await fetch(
          `${API_BASE}/events/${sessionId}`
        );

        const data = await response.json();

        if (data.success) {
          const databaseEvents =
            data.events.map((event) => ({
              id: event.id,
              time: new Date(
                event.created_at
              ).toLocaleTimeString(),
              message: event.message,
              severity: event.severity,
              faceCount: event.face_count,
            }));

          setEvents(databaseEvents);
        }
      } catch (error) {
        console.error(
          "Failed to load events:",
          error
        );
      }
    };

    loadEvents();
  }, [sessionId]);

  /* =====================================================
     WEBRTC
  ===================================================== */

  useEffect(() => {
    const socket = io("https://192.168.29.227:5000", {
      transports: ["websocket"],
      secure: true,
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      console.log(
        "Laptop connected to signaling server"
      );

      socket.emit(
        "join-session",
        sessionId
      );
    });

    socket.on("peer-joined", async () => {
      try {
        console.log(
          "Phone joined session."
        );

        const peer =
          new RTCPeerConnection({
            iceServers: [
              {
                urls:
                  "stun:stun.l.google.com:19302",
              },
            ],
          });

        peerRef.current = peer;

        peer.addTransceiver(
          "video",
          {
            direction: "recvonly",
          }
        );

        peer.ontrack = (event) => {
          console.log(
            "Phone video received."
          );

          if (
            phoneVideoRef.current &&
            event.streams[0]
          ) {
            phoneVideoRef.current.srcObject =
              event.streams[0];

            setPhoneConnected(true);
          }
        };

        peer.onicecandidate = (event) => {
          if (event.candidate) {
            socket.emit(
              "ice-candidate",
              {
                sessionId,
                candidate:
                  event.candidate,
              }
            );
          }
        };

        peer.onconnectionstatechange =
          () => {
            console.log(
              "Laptop WebRTC state:",
              peer.connectionState
            );

            if (
              peer.connectionState ===
              "connected"
            ) {
              setPhoneConnected(true);
            }

            if (
              peer.connectionState ===
                "disconnected" ||
              peer.connectionState ===
                "failed" ||
              peer.connectionState ===
                "closed"
            ) {
              setPhoneConnected(false);
            }
          };

        const offer =
          await peer.createOffer();

        await peer.setLocalDescription(
          offer
        );

        socket.emit("offer", {
          sessionId,
          offer,
        });
      } catch (error) {
        console.error(
          "Laptop WebRTC error:",
          error
        );
      }
    });

    socket.on("phone-detection", async ({ sessionId: incomingSessionId, detection }) => {
      if (incomingSessionId !== sessionId || !detection) return;

      const { type, faceCount: detectedFaceCount } = detection;
      setPhoneFaceCount(detectedFaceCount ?? 0);

      const now = Date.now();
      const last = lastPhoneEventRef.current;
      const shouldRecord =
        last.type !== type ||
        now - (last.time || 0) >= 3000;

      if (!shouldRecord) return;

      lastPhoneEventRef.current = { type, time: now };

      if (type === "NO_FACE") {
        setViolationCount((previous) => previous + 1);
        setSuspicionScore((current) => Math.min(current + 10, 150));
      } else if (type === "MULTIPLE_FACES") {
        setViolationCount((previous) => previous + 3);
        setSuspicionScore((current) => Math.min(current + 30, 150));
      }

      const phoneEvent = {
        id: `phone-${now}`,
        type,
        message:
          type === "NORMAL"
            ? "Phone: Face detected"
            : type === "NO_FACE"
            ? "Phone: Face not detected"
            : "Phone: Multiple people detected",
        severity:
          type === "MULTIPLE_FACES"
            ? "HIGH"
            : type === "NO_FACE"
            ? "WARNING"
            : "NORMAL",
        faceCount: detectedFaceCount ?? 0,
        time: new Date().toLocaleTimeString(),
      };

      setEvents((previous) => [phoneEvent, ...previous]);
      await saveEventToDatabase(phoneEvent);
    });

    socket.on("answer", async (answer) => {
      try {
        console.log(
          "Answer received on laptop"
        );

        if (peerRef.current) {
          await peerRef.current.setRemoteDescription(
            new RTCSessionDescription(
              answer
            )
          );

          for (
            const candidate of
            pendingCandidatesRef.current
          ) {
            await peerRef.current.addIceCandidate(
              new RTCIceCandidate(
                candidate
              )
            );
          }

          pendingCandidatesRef.current = [];
        }
      } catch (error) {
        console.error(
          "Laptop answer error:",
          error
        );
      }
    });

    socket.on(
      "ice-candidate",
      async (candidate) => {
        try {
          if (!peerRef.current) {
            pendingCandidatesRef.current.push(
              candidate
            );
            return;
          }

          if (
            !peerRef.current.remoteDescription
          ) {
            pendingCandidatesRef.current.push(
              candidate
            );
            return;
          }

          await peerRef.current.addIceCandidate(
            new RTCIceCandidate(candidate)
          );
        } catch (error) {
          console.error(
            "Laptop ICE error:",
            error
          );
        }
      }
    );

    socket.on("disconnect", () => {
      console.log(
        "Laptop signaling disconnected"
      );

      setPhoneConnected(false);
    });

    return () => {
      socket.disconnect();

      if (peerRef.current) {
        peerRef.current.close();
      }
    };
  }, [sessionId]);

  /* =====================================================
     SAVE EVENT TO DATABASE
  ===================================================== */

  const saveEventToDatabase = async (
    event
  ) => {
    try {
      const response = await fetch(
        `${API_BASE}/events`,
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            sessionId,
            eventType: event.type,
            message: event.message,
            severity: event.severity,
            faceCount: event.faceCount,
          }),
        }
      );

      const data =
        await response.json();

      if (!data.success) {
        console.error(
          "Event was not saved:",
          data.message
        );

        return;
      }

      console.log(
        "✅ Event saved to database:",
        data.eventId
      );

      return data.eventId;
    } catch (error) {
      console.error(
        "❌ Database event error:",
        error
      );
    }
  };

  /* =====================================================
     AI DETECTION HANDLER
  ===================================================== */

  const handleDetection = async (
    detection
  ) => {
    const {
      type,
      faceCount: detectedFaceCount,
    } = detection;

    const now = Date.now();
    const last = lastEventRef.current;

    if (
      last.type === type &&
      now - (last.time || 0) < 3000
    ) {
      setFaceCount(detectedFaceCount);
      return;
    }

    lastEventRef.current = { type, time: now };

    setFaceCount(
      detectedFaceCount
    );

    let message = "";
    let severity = "";

    if (type === "NORMAL") {
      message = "Face detected";
      severity = "NORMAL";
    }

    if (type === "NO_FACE") {
      message = "Face not detected";
      severity = "WARNING";
    }

    if (type === "MULTIPLE_FACES") {
      message =
        "Multiple people detected";
      severity = "HIGH";
    }

    const newEvent = {
      id: Date.now(),
      type,
      message,
      severity,
      faceCount:
        detectedFaceCount,
      time: new Date().toLocaleTimeString(),
    };

    /* Update dashboard */
    setEvents(
      (previousEvents) => [
        newEvent,
        ...previousEvents,
      ]
    );

    /* Update suspicion score */
    if (type === "NORMAL") {
      setDetectionMessage("Normal");
    }

    if (type === "NO_FACE") {
      setDetectionMessage("Face not detected");

      setViolationCount((previous) => previous + 1);
      setSuspicionScore((current) =>
        Math.min(current + 10, 150)
      );
    }

    if (type === "MULTIPLE_FACES") {
      setDetectionMessage(
        "Multiple people detected"
      );

      setViolationCount((previous) => previous + 3);
      setSuspicionScore((current) =>
        Math.min(current + 30, 150)
      );
    }

    /* Save event to MySQL */
    await saveEventToDatabase(
      newEvent
    );
  };

  /* =====================================================
     DASHBOARD UI
  ===================================================== */

  return (
    <div className="min-h-screen bg-slate-950 text-white">

      <header className="border-b border-slate-800 bg-slate-900/80">

        <div className="flex items-center justify-between px-8 py-5">

          <div>
            <h1 className="text-2xl font-bold">
              AI Proctoring
            </h1>

            <p className="text-sm text-slate-400">
              Multi-View Proctoring System
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-full bg-green-500/10 px-4 py-2 text-green-400">

            <span className="h-2.5 w-2.5 rounded-full bg-green-400" />

            System Active

          </div>

        </div>

      </header>

      <div className="flex">

        <aside className="min-h-[calc(100vh-89px)] w-64 border-r border-slate-800 bg-slate-900/40 p-5">

          <nav className="space-y-2">

            <div className="rounded-lg bg-slate-800 px-4 py-3 font-medium">
              Dashboard
            </div>

            <div className="rounded-lg px-4 py-3 text-slate-400">
              Live Monitor
            </div>

            <div className="rounded-lg px-4 py-3 text-slate-400">
              Events
            </div>

            <div className="rounded-lg px-4 py-3 text-slate-400">
              Reports
            </div>

            <div className="rounded-lg px-4 py-3 text-slate-400">
              Settings
            </div>

          </nav>

        </aside>

        <main className="flex-1 p-8">

          <div className="mb-8">

            <h2 className="text-3xl font-bold">
              Multi-View Monitoring
            </h2>

            <p className="mt-2 text-slate-400">
              Monitor multiple views and analyze suspicious activity.
            </p>

          </div>

          {/* CAMERA GRID */}

          <div className="grid gap-6 md:grid-cols-2">

            {/* LAPTOP */}

            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">

              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">

                <div>

                  <h3 className="font-semibold">
                    View 1 — Laptop Camera
                  </h3>

                  <p className="text-sm text-slate-500">
                    Primary View
                  </p>

                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs ${
                    cameraConnected
                      ? "bg-green-500/10 text-green-400"
                      : "bg-red-500/10 text-red-400"
                  }`}
                >
                  {cameraConnected
                    ? "Connected"
                    : "Disconnected"}
                </span>

              </div>

              <CameraFeed
                onStatusChange={
                  setCameraConnected
                }
                onDetection={
                  handleDetection
                }
              />

            </div>

            {/* PHONE */}

            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">

              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">

                <div>

                  <h3 className="font-semibold">
                    View 2 — Smartphone Camera
                  </h3>

                  <p className="text-sm text-slate-500">
                    Secondary View
                  </p>

                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs ${
                    phoneConnected
                      ? "bg-green-500/10 text-green-400"
                      : "bg-yellow-500/10 text-yellow-400"
                  }`}
                >
                  {phoneConnected
                    ? "Connected"
                    : "Waiting"}
                </span>

              </div>

              <div className="relative aspect-video bg-black">

                <video
                  ref={phoneVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />

                {!phoneConnected && (
                  <div className="absolute inset-0 flex items-center justify-center">

                    <div className="text-center">

                      <div className="text-4xl">
                        📱
                      </div>

                      <p className="mt-3 text-slate-500">
                        Waiting for smartphone...
                      </p>

                    </div>

                  </div>
                )}

              </div>

            </div>

          </div>

          {/* QR */}

          <div className="mt-6 max-w-md">
            <SessionQR
              sessionId={sessionId}
            />
          </div>

          {/* STATISTICS */}

          <div className="mt-6 grid gap-6 md:grid-cols-5">

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">

              <p className="text-sm text-slate-400">
                Suspicion Score
              </p>

              <p
                className={`mt-2 text-3xl font-bold ${
                  suspicionScore >= 121
                    ? "text-red-500"
                    : suspicionScore >= 91
                    ? "text-orange-400"
                    : suspicionScore >= 61
                    ? "text-yellow-400"
                    : "text-green-400"
                }`}
              >
                {suspicionScore}
              </p>

              <p className="mt-1 text-sm text-slate-400">
                {detectionMessage}
              </p>

              <p className={`mt-2 text-sm font-semibold ${
                riskLevel === "CRITICAL"
                  ? "text-red-500"
                  : riskLevel === "HIGH"
                  ? "text-orange-400"
                  : riskLevel === "MEDIUM"
                  ? "text-yellow-400"
                  : "text-green-400"
              }`}>
                Risk Level: {riskLevel}
              </p>

            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">

              <p className="text-sm text-slate-400">
                Faces Detected
              </p>

              <p className="mt-2 text-3xl font-bold">
                {faceCount}
              </p>

              <p className="mt-1 text-sm text-slate-500">
                Laptop: {faceCount} · Phone: {phoneFaceCount}
              </p>

            </div>
            
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">

              <p className="text-sm text-slate-400">
                Violations
              </p>

              <p className="mt-2 text-3xl font-bold">
                {violationCount}
              </p>

              <p className="mt-1 text-sm text-slate-500">
                Suspicious activities
              </p>

</div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">

              <p className="text-sm text-slate-400">
                Detected Events
              </p>

              <p className="mt-2 text-3xl font-bold">
                {events.length}
              </p>

              <p className="mt-1 text-sm text-slate-500">
                Current session
              </p>

            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">

              <p className="text-sm text-slate-400">
                AI Status
              </p>

              <p className="mt-2 text-3xl font-bold text-green-400">
                Active
              </p>

              <p className="mt-1 text-sm text-slate-500">
                Laptop + Phone AI
              </p>

            </div>

          </div>

          {/* EVENT TIMELINE */}

          <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">

            <div className="flex items-center justify-between">

              <div>

                <h3 className="text-lg font-semibold">
                  AI Event Timeline
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  Real-time proctoring events
                </p>

              </div>

              <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-400">
                {events.length} Events
              </span>

            </div>

            <div className="mt-5 space-y-3">

              {events.length === 0 ? (

                <div className="rounded-lg border border-dashed border-slate-700 p-5 text-center text-sm text-slate-500">
                  No AI events detected yet.
                </div>

              ) : (

                events.map((event) => (

                  <div
                    key={event.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-4"
                  >

                    <div className="flex items-center gap-4">

                      <div
                        className={`h-3 w-3 rounded-full ${
                          event.severity ===
                          "HIGH"
                            ? "bg-red-500"
                            : event.severity ===
                              "WARNING"
                            ? "bg-yellow-400"
                            : "bg-green-400"
                        }`}
                      />

                      <div>

                        <p className="text-sm font-medium">
                          {event.message}
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          Faces detected:{" "}
                          {event.faceCount}
                        </p>

                      </div>

                    </div>

                    <span className="text-xs text-slate-500">
                      {event.time}
                    </span>

                  </div>

                ))

              )}

            </div>

          </div>

        </main>

      </div>

    </div>
  );
}

/* =========================================================
   APP ROUTING
========================================================= */

function App() {
  if (
    window.location.pathname ===
    "/phone"
  ) {
    return <PhoneCamera />;
  }

  return <Dashboard />;
}

export default App;
