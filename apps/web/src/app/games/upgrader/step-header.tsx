'use client';

export function StepHeader() {
  return (
    <div className="upgrader-steps">
      <div className="upgrader-steps__card" data-step="1">
        <div className="upgrader-steps__num">1</div>
        <div className="upgrader-steps__text">
          <strong>Bahsini gir</strong>
          <span>kaynak değerini belirle.</span>
        </div>
      </div>
      <div className="upgrader-steps__card" data-step="2">
        <div className="upgrader-steps__num">2</div>
        <div className="upgrader-steps__text">
          <strong>Çarpan veya hedef seç</strong>
          <span>multiplier preset'i ya da skin arayarak.</span>
        </div>
      </div>
      <div className="upgrader-steps__card" data-step="3">
        <div className="upgrader-steps__num">3</div>
        <div className="upgrader-steps__text">
          <strong>Döndür ve yükselt</strong>
          <span>tutarsan skin senin olur.</span>
        </div>
      </div>
    </div>
  );
}
