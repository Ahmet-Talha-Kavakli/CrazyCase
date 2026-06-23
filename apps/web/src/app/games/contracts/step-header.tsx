'use client';

export function StepHeader() {
  return (
    <div className="contracts-steps">
      <div className="contracts-steps__card" data-step="1">
        <div className="contracts-steps__num">1</div>
        <div className="contracts-steps__text">
          <strong>3-10 skin seç</strong>
          <span>aşağıdaki havuzdan slota ekle.</span>
        </div>
      </div>
      <div className="contracts-steps__card" data-step="2">
        <div className="contracts-steps__num">2</div>
        <div className="contracts-steps__text">
          <strong>Zorluk seç</strong>
          <span>sakin / orta / çılgın aralık.</span>
        </div>
      </div>
      <div className="contracts-steps__card" data-step="3">
        <div className="contracts-steps__num">3</div>
        <div className="contracts-steps__text">
          <strong>Kontratı çalıştır</strong>
          <span>tek skin kazanırsın.</span>
        </div>
      </div>
    </div>
  );
}
