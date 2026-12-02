import React from 'react';

interface WatermarkOverlayProps {
  studentName: string;
  studentId: string;
  quizId: string;
}

export const WatermarkOverlay: React.FC<WatermarkOverlayProps> = ({
  studentName,
  studentId,
  quizId,
}) => {
  const stamp = `${studentName} • ${studentId} • ${quizId}`;
  const cells = Array.from({ length: 18 }, (_, i) => i);

  return (
    <div className="watermark-overlay" aria-hidden="true">
      {cells.map((idx) => (
        <div key={idx} className="watermark-cell">
          <span>{stamp}</span>
          <small>PROCTORED • DO NOT CAPTURE</small>
        </div>
      ))}
    </div>
  );
};
