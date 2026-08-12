import { QRCodeSVG } from "qrcode.react";

function SessionQR({ sessionId }) {
  const phoneUrl = `https://192.168.29.227:5173/phone?session=${sessionId}`;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h3 className="text-lg font-semibold text-white">
        Connect Smartphone
      </h3>

      <p className="mt-2 text-sm text-slate-400">
        Scan this QR code using your smartphone.
      </p>

      <div className="mt-5 flex justify-center rounded-xl bg-white p-5">
        <QRCodeSVG
          value={phoneUrl}
          size={220}
          level="M"
        />
      </div>

      <div className="mt-5 rounded-lg bg-slate-800 p-3">
        <p className="text-xs text-slate-400">
          Session ID
        </p>

        <p className="mt-1 font-mono text-sm text-white">
          {sessionId}
        </p>
      </div>

      <div className="mt-3 break-all text-xs text-slate-500">
        {phoneUrl}
      </div>
    </div>
  );
}

export default SessionQR;