import { useEffect, useRef, useState } from "react";
import * as tf from "@tensorflow/tfjs";
import * as blazeface from "@tensorflow-models/blazeface";

function FaceDetection({ videoRef, onDetection }) {
  const canvasRef = useRef(null);
  const modelRef = useRef(null);
  const animationRef = useRef(null);

  const lastStateRef = useRef("");

  const [status, setStatus] = useState("Loading AI model...");
  const [faceCount, setFaceCount] = useState(0);

  useEffect(() => {
    let stopped = false;

    const loadModel = async () => {
      try {
        await tf.ready();

        const model = await blazeface.load();

        if (stopped) return;

        modelRef.current = model;
        setStatus("AI Detection Active");

        detectFaces();
      } catch (error) {
        console.error("AI model error:", error);
        setStatus("AI model failed to load.");
      }
    };

    const detectFaces = async () => {
      if (stopped) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const model = modelRef.current;

      if (
        !video ||
        !canvas ||
        !model ||
        video.readyState < 2 ||
        video.videoWidth === 0
      ) {
        animationRef.current =
          requestAnimationFrame(detectFaces);

        return;
      }

      try {
        const predictions = await model.estimateFaces(
          video,
          false
        );

        const count = predictions.length;

        setFaceCount(count);

        let state = "NORMAL";

        if (count === 0) {
          state = "NO_FACE";
        } else if (count === 1) {
          state = "NORMAL";
        } else {
          state = "MULTIPLE_FACES";
        }

        // Only send event when state changes
        if (state !== lastStateRef.current) {
          lastStateRef.current = state;

          if (onDetection) {
            onDetection({
              type: state,
              faceCount: count,
            });
          }
        }

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        const ctx = canvas.getContext("2d");

        ctx.clearRect(
          0,
          0,
          canvas.width,
          canvas.height
        );

        predictions.forEach((prediction) => {
          const start = prediction.topLeft;
          const end = prediction.bottomRight;

          const x = start[0];
          const y = start[1];

          const width = end[0] - start[0];
          const height = end[1] - start[1];

          const boxColor =
            count >= 2
              ? "#ef4444"
              : "#22c55e";

          ctx.strokeStyle = boxColor;
          ctx.lineWidth = 4;

          ctx.strokeRect(
            x,
            y,
            width,
            height
          );

          ctx.fillStyle = boxColor;
          ctx.font = "18px Arial";

          ctx.fillText(
            count >= 2
              ? "Suspicious"
              : "Face",
            x,
            Math.max(y - 8, 20)
          );
        });
      } catch (error) {
        console.error(
          "Face detection error:",
          error
        );
      }

      animationRef.current =
        requestAnimationFrame(detectFaces);
    };

    loadModel();

    return () => {
      stopped = true;

      if (animationRef.current) {
        cancelAnimationFrame(
          animationRef.current
        );
      }
    };
  }, [videoRef, onDetection]);

  let detectionMessage = "Checking...";

  if (faceCount === 0) {
    detectionMessage = "⚠️ Face Not Detected";
  } else if (faceCount === 1) {
    detectionMessage = "🟢 Normal";
  } else {
    detectionMessage = "🔴 Multiple People";
  }

  return (
    <>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      <div className="absolute right-4 top-4 rounded-lg bg-black/75 px-4 py-3 text-sm text-white">
        <div>{status}</div>

        <div className="mt-1">
          Faces Detected:{" "}
          <span className="font-bold">
            {faceCount}
          </span>
        </div>

        <div className="mt-1">
          {detectionMessage}
        </div>
      </div>
    </>
  );
}

export default FaceDetection;