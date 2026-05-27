/**
 * 구구단 히어로즈 (GuGuDan Heroes) - 핵심 게임 엔진 및 인터랙티브 스크립트
 */

// --- 글로벌 게임 상태 관리 객체 ---
const gameState = {
  currentMode: 'practice', // 'practice', 'challenge', 'timeattack'
  selectedDans: [],        // 연습모드에서 선택한 단 목록
  score: 0,
  combo: 0,
  maxCombo: 0,
  currentQuestionIndex: 0,
  totalQuestions: 10,       // 도전 모드 기본 문항 수
  questions: [],           // 출제된 문제 리스트
  incorrectQuestions: [],  // 오답 목록
  startTime: null,
  timerInterval: null,
  timeLeft: 30,            // 타임어택 제한 시간 (초)
  maxTime: 30,
  currentAnswer: '',
  unlockedBadges: JSON.parse(localStorage.getItem('gugudan_badges')) || [],
  lastQuestionTime: null,  // 개별 문제 시작 시간 (번개 영웅 배지 판정용)
  isSpeedyUnlockedThisRun: false
};

// --- 동물 배지 정보 정의 ---
const BADGES = {
  first: { id: 'badge-first', name: '구구단 새싹', emoji: '🐣', condition: '첫 문제 정답!' },
  perfect: { id: 'badge-perfect', name: '만점 천재', emoji: '👑', condition: '도전 모드 10문제 만점!' },
  speedy: { id: 'badge-speedy', name: '번개 영웅', emoji: '⚡', condition: '3초 안에 정답 맞추기!' },
  combo: { id: 'badge-combo', name: '콤보 대왕', emoji: '🔥', condition: '5콤보 달성!' }
};

// --- DOM 엘리먼트 참조 ---
const DOM = {
  screens: {
    main: document.getElementById('screen-main'),
    setup: document.getElementById('screen-setup'),
    game: document.getElementById('screen-game'),
    result: document.getElementById('screen-result')
  },
  header: {
    badge: document.getElementById('header-badge'),
    subtitle: document.getElementById('header-subtitle')
  },
  mainMenu: {
    btnPractice: document.getElementById('btn-mode-practice'),
    btnChallenge: document.getElementById('btn-mode-challenge'),
    btnTimeattack: document.getElementById('btn-mode-timeattack')
  },
  setup: {
    grid: document.getElementById('gugu-select-grid'),
    btnStart: document.getElementById('btn-setup-start'),
    btnBack: document.getElementById('btn-setup-back')
  },
  game: {
    score: document.getElementById('game-score'),
    progressWrapper: document.getElementById('hud-progress-wrapper'),
    progressLabel: document.getElementById('progress-label'),
    progressText: document.getElementById('game-progress'),
    progressBar: document.getElementById('game-progress-bar'),
    comboBadge: document.getElementById('game-combo-badge'),
    quizCard: document.getElementById('quiz-card'),
    num1: document.getElementById('num1'),
    num2: document.getElementById('num2'),
    answerField: document.getElementById('answer-field'),
    btnQuit: document.getElementById('btn-game-quit')
  },
  result: {
    emoji: document.getElementById('result-emoji'),
    title: document.getElementById('result-title'),
    subtitle: document.getElementById('result-subtitle'),
    leftLabel: document.getElementById('summary-left-label'),
    rightLabel: document.getElementById('summary-right-label'),
    score: document.getElementById('result-score'),
    accuracy: document.getElementById('result-accuracy'),
    incorrectSection: document.getElementById('incorrect-section'),
    btnToggleIncorrect: document.getElementById('btn-incorrect-toggle'),
    incorrectList: document.getElementById('incorrect-list'),
    incorrectCount: document.getElementById('incorrect-count'),
    btnRestart: document.getElementById('btn-result-restart'),
    btnHome: document.getElementById('btn-result-home')
  },
  canvas: document.getElementById('effect-canvas'),
  themeDots: {
    pink: document.getElementById('theme-pink'),
    blue: document.getElementById('theme-blue'),
    mint: document.getElementById('theme-mint')
  }
};

// ==========================================
// 1. Web Audio API 사운드 매니저
// ==========================================
class SoundManager {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
  }

  playTone(freq, type, duration, delay = 0) {
    this.init();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime + delay);

    gain.gain.setValueAtTime(0.15, this.ctx.currentTime + delay);
    // 지수식 볼륨 감소 (부드러운 페이드아웃)
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + delay + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(this.ctx.currentTime + delay);
    osc.stop(this.ctx.currentTime + delay + duration);
  }

  playClick() {
    this.playTone(600, 'sine', 0.08);
  }

  playCorrect() {
    // 도(523Hz) - 미(659Hz) - 솔(784Hz) - 도(1046Hz) 아르페지오 (청량한 8비트 사운드)
    const tones = [523.25, 659.25, 783.99, 1046.50];
    tones.forEach((freq, index) => {
      this.playTone(freq, 'triangle', 0.15, index * 0.06);
    });
  }

  playIncorrect() {
    // 웅~ 하는 하강 실로폰음
    this.init();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, this.ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(110, this.ctx.currentTime + 0.35);

    gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.35);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.35);
  }

  playGameOver() {
    // 도-솔-미-도 하강음
    const tones = [523.25, 392.00, 329.63, 261.63];
    tones.forEach((freq, index) => {
      this.playTone(freq, 'sawtooth', 0.25, index * 0.12);
    });
  }

  playGameClear() {
    // 화려하고 웅장한 클리어 팡파르
    const arpeggio = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50];
    arpeggio.forEach((freq, index) => {
      this.playTone(freq, 'triangle', 0.2, index * 0.08);
    });
    setTimeout(() => {
      this.playTone(1046.50, 'sine', 0.5, 0);
      this.playTone(1318.51, 'sine', 0.5, 0.05);
    }, arpeggio.length * 80);
  }

  playTick() {
    this.playTone(880, 'sine', 0.03);
  }
}

const sound = new SoundManager();

// ==========================================
// 2. Canvas 기반 별가루/파티클 시스템
// ==========================================
class EffectManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.animationFrame = null;
    this.resize();

    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = rect.height;
  }

  spawnExplosion(x, y) {
    const colors = ['#FF9a9e', '#fecfef', '#a1c4fd', '#c2e9fb', '#a8ff78', '#78ffd6', '#fed330', '#45aaf2'];
    const particleCount = 28;

    for (let i = 0; i < particleCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 4.5;
      this.particles.push({
        x: x || this.canvas.width / 2,
        y: y || this.canvas.height / 2 - 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        decay: 0.02 + Math.random() * 0.03,
        rotation: Math.random() * Math.PI,
        rotationSpeed: (Math.random() - 0.5) * 0.1,
        type: Math.random() > 0.5 ? 'star' : 'heart'
      });
    }

    if (!this.animationFrame) {
      this.update();
    }
  }

  drawStar(ctx, cx, cy, spikes, outerRadius, innerRadius, color, alpha, rotation) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    let rot = Math.PI / 2 * 3;
    let x = 0;
    let y = 0;
    const step = Math.PI / spikes;

    for (let i = 0; i < spikes; i++) {
      x = Math.cos(rot) * outerRadius;
      y = Math.sin(rot) * outerRadius;
      ctx.lineTo(x, y);
      rot += step;

      x = Math.cos(rot) * innerRadius;
      y = Math.sin(rot) * innerRadius;
      ctx.lineTo(x, y);
      rot += step;
    }
    ctx.lineTo(0, -outerRadius);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawHeart(ctx, x, y, size, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + size / 4);
    ctx.quadraticCurveTo(x, y, x - size / 2, y);
    ctx.quadraticCurveTo(x - size, y, x - size, y + size / 2);
    ctx.quadraticCurveTo(x - size, y + size, x, y + size * 1.3);
    ctx.quadraticCurveTo(x + size, y + size, x + size, y + size / 2);
    ctx.quadraticCurveTo(x + size, y, x + size / 2, y);
    ctx.quadraticCurveTo(x, y, x, y + size / 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  update() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08; // 약한 중력 작용
      p.alpha -= p.decay;
      p.rotation += p.rotationSpeed;

      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      if (p.type === 'star') {
        this.drawStar(this.ctx, p.x, p.y, 5, p.size, p.size / 2, p.color, p.alpha, p.rotation);
      } else {
        this.drawHeart(this.ctx, p.x, p.y, p.size, p.color, p.alpha);
      }
    }

    if (this.particles.length > 0) {
      this.animationFrame = requestAnimationFrame(() => this.update());
    } else {
      this.animationFrame = null;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}

let effects;

// ==========================================
// 3. UI 테마 관리자
// ==========================================
function setTheme(theme) {
  const root = document.body;
  root.className = ''; // 기존 테마 리셋
  
  if (theme === 'pink') {
    root.classList.add('theme-pink');
  } else if (theme === 'blue') {
    root.classList.add('theme-blue');
  } else if (theme === 'mint') {
    root.classList.add('theme-mint');
  }
  
  localStorage.setItem('gugudan_theme', theme);
}

// ==========================================
// 4. 네비게이션 및 화면 제어
// ==========================================
function showScreen(screenKey) {
  Object.keys(DOM.screens).forEach(key => {
    DOM.screens[key].classList.remove('active');
  });
  
  DOM.screens[screenKey].classList.add('active');

  // 화면별 헤더 레이블 조정
  if (screenKey === 'main') {
    DOM.header.badge.innerText = 'GU GU DAN';
    DOM.header.subtitle.innerText = '신나게 놀면서 배우는 구구단!';
  } else if (screenKey === 'game') {
    DOM.header.badge.innerText = 'PLAYING';
    const modeKorean = {
      practice: '연습 모드 🎯',
      challenge: '도전 모드 🏆',
      timeattack: '타임어택 ⚡'
    };
    DOM.header.subtitle.innerText = `${modeKorean[gameState.currentMode]} 열심히 풀어봐요!`;
  } else if (screenKey === 'result') {
    DOM.header.badge.innerText = 'RESULT';
    DOM.header.subtitle.innerText = '대단해요! 멋진 도전을 마쳤어요!';
  }
}

// ==========================================
// 5. 게임 핵심 비즈니스 로직
// ==========================================

// --- 문제 출제 생성기 ---
function generateQuestion() {
  let dan;
  if (gameState.currentMode === 'practice' && gameState.selectedDans.length > 0) {
    // 연습 모드에서 특정 단들을 선택한 경우
    const randIndex = Math.floor(Math.random() * gameState.selectedDans.length);
    dan = gameState.selectedDans[randIndex];
  } else {
    // 도전/타임어택 혹은 선택된 단이 없는 연습 모드: 2단 ~ 9단 랜덤
    dan = Math.floor(Math.random() * 8) + 2;
  }
  const num = Math.floor(Math.random() * 8) + 2; // 2 ~ 9 랜덤 곱함수

  return {
    num1: dan,
    num2: num,
    answer: dan * num
  };
}

// --- 게임 시작 전 리셋 ---
function startGame(mode) {
  gameState.currentMode = mode;
  gameState.score = 0;
  gameState.combo = 0;
  gameState.maxCombo = 0;
  gameState.currentQuestionIndex = 0;
  gameState.questions = [];
  gameState.incorrectQuestions = [];
  gameState.currentAnswer = '';
  gameState.isSpeedyUnlockedThisRun = false;
  
  DOM.game.score.innerText = '0';
  DOM.game.comboBadge.classList.remove('active');
  DOM.game.answerField.value = '';

  // 모드별 레이아웃 튜닝
  if (mode === 'practice') {
    DOM.game.progressLabel.innerText = '푼 문제';
    DOM.game.progressText.innerText = '0개';
    DOM.game.progressBar.style.width = '100%';
    DOM.game.progressBar.className = 'progress-bar'; // 경고 클래스 제거
    // 연습 시작
    nextQuestion();
  } else if (mode === 'challenge') {
    DOM.game.progressLabel.innerText = '문제';
    DOM.game.progressText.innerText = `1 / ${gameState.totalQuestions}`;
    DOM.game.progressBar.style.width = '10%';
    DOM.game.progressBar.className = 'progress-bar';
    gameState.startTime = new Date();
    nextQuestion();
  } else if (mode === 'timeattack') {
    DOM.game.progressLabel.innerText = '시간';
    DOM.game.progressText.innerText = '30초';
    gameState.timeLeft = gameState.maxTime;
    DOM.game.progressBar.style.width = '100%';
    DOM.game.progressBar.className = 'progress-bar';
    
    nextQuestion();
    
    // 타임어택 전용 타이머 구동
    clearInterval(gameState.timerInterval);
    gameState.timerInterval = setInterval(() => {
      gameState.timeLeft -= 0.1;
      if (gameState.timeLeft <= 0) {
        gameState.timeLeft = 0;
        endGame();
      }
      
      // UI 업데이트
      DOM.game.progressText.innerText = `${Math.ceil(gameState.timeLeft)}초`;
      const percentage = (gameState.timeLeft / gameState.maxTime) * 100;
      DOM.game.progressBar.style.width = `${percentage}%`;

      // 남은 시간에 따른 테마 경고 연출
      if (gameState.timeLeft <= 6) {
        DOM.game.progressBar.className = 'progress-bar danger';
        // 1초 단위로 경고음 재생
        if (Math.abs((gameState.timeLeft * 10) % 10) < 0.1) {
          sound.playTick();
        }
      } else if (gameState.timeLeft <= 15) {
        DOM.game.progressBar.className = 'progress-bar warning';
      } else {
        DOM.game.progressBar.className = 'progress-bar';
      }
    }, 100);
  }

  showScreen('game');
}

// --- 다음 문제 출제 ---
function nextQuestion() {
  gameState.currentAnswer = '';
  DOM.game.answerField.value = '';
  DOM.game.answerField.placeholder = '?';
  
  const q = generateQuestion();
  gameState.questions.push(q);
  
  // HUD 진행도 업데이트
  if (gameState.currentMode === 'challenge') {
    DOM.game.progressText.innerText = `${gameState.currentQuestionIndex + 1} / ${gameState.totalQuestions}`;
    DOM.game.progressBar.style.width = `${((gameState.currentQuestionIndex + 1) / gameState.totalQuestions) * 100}%`;
  }

  // 문제 표시 연출 (살짝 통통 튀는 애니메이션 적용)
  DOM.game.num1.innerText = q.num1;
  DOM.game.num2.innerText = q.num2;
  
  // 애니메이션 트리거
  DOM.game.num1.style.animation = 'none';
  DOM.game.num2.style.animation = 'none';
  // 브라우저 리플로우 강제
  void DOM.game.num1.offsetWidth;
  
  DOM.game.num1.style.animation = 'popIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
  DOM.game.num2.style.animation = 'popIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275) 0.05s';

  // 개별 문제 카운터 시작 (배지 획득용)
  gameState.lastQuestionTime = new Date();
}

// --- 정답 확인 로직 ---
function submitAnswer() {
  if (!gameState.currentAnswer) return;

  const currentQ = gameState.questions[gameState.questions.length - 1];
  const userAnswer = parseInt(gameState.currentAnswer, 10);
  const isCorrect = userAnswer === currentQ.answer;

  // 번개 영웅 배지 판정 (3초 이내 응답)
  const timeTaken = (new Date() - gameState.lastQuestionTime) / 1000;

  if (isCorrect) {
    // 1. 정답 연출
    sound.playCorrect();
    
    // 점수 및 콤보 갱신
    gameState.combo++;
    if (gameState.combo > gameState.maxCombo) {
      gameState.maxCombo = gameState.combo;
    }

    // 기본 점수 10점 + 콤보 보너스
    const comboBonus = Math.floor(gameState.combo / 2);
    const scoreGain = 10 + comboBonus;
    gameState.score += scoreGain;
    DOM.game.score.innerText = gameState.score;

    // 콤보 배지 노출
    if (gameState.combo >= 2) {
      DOM.game.comboBadge.innerText = `${gameState.combo} COMBO! 🔥`;
      DOM.game.comboBadge.classList.add('active');
    }

    // Canvas 별가루 효과 터뜨리기
    const rect = DOM.game.answerField.getBoundingClientRect();
    const appRect = DOM.canvas.getBoundingClientRect();
    const explosionX = rect.left - appRect.left + rect.width / 2;
    const explosionY = rect.top - appRect.top + rect.height / 2 - 20;
    effects.spawnExplosion(explosionX, explosionY);

    // 타임어택 모드 시간 보너스
    if (gameState.currentMode === 'timeattack') {
      gameState.timeLeft = Math.min(gameState.maxTime, gameState.timeLeft + 2); // 정답시 +2초
      if (gameState.combo % 5 === 0) {
        gameState.timeLeft = Math.min(gameState.maxTime, gameState.timeLeft + 5); // 5콤보 달성 시 +5초 보너스
        // 보너스 시간 알림
        DOM.game.comboBadge.innerText = `+5초 보너스! ⚡`;
      }
    }

    // 배지 즉시 언락 조건 검사
    checkImmediateBadges(timeTaken);

  } else {
    // 2. 오답 연출
    sound.playIncorrect();
    
    // 콤보 깨짐
    gameState.combo = 0;
    DOM.game.comboBadge.classList.remove('active');

    // 퀴즈 쉐이크 애니메이션
    DOM.game.quizCard.classList.add('shake');
    setTimeout(() => {
      DOM.game.quizCard.classList.remove('shake');
    }, 400);

    // 오답 노트 기록
    gameState.incorrectQuestions.push({
      num1: currentQ.num1,
      num2: currentQ.num2,
      correct: currentQ.answer,
      yours: userAnswer
    });
  }

  // 3. 진행 흐름 처리
  if (gameState.currentMode === 'practice') {
    gameState.currentQuestionIndex++;
    DOM.game.progressText.innerText = `${gameState.currentQuestionIndex}개`;
    setTimeout(nextQuestion, 400);
  } else if (gameState.currentMode === 'challenge') {
    gameState.currentQuestionIndex++;
    if (gameState.currentQuestionIndex >= gameState.totalQuestions) {
      setTimeout(endGame, 400);
    } else {
      setTimeout(nextQuestion, 400);
    }
  } else if (gameState.currentMode === 'timeattack') {
    // 무한 출제
    gameState.currentQuestionIndex++;
    setTimeout(nextQuestion, 400);
  }
}

// --- 게임 종료 및 결과 처리 ---
function endGame() {
  clearInterval(gameState.timerInterval);
  
  // 게임 모드에 따른 최종 리포트 설정
  if (gameState.currentMode === 'practice') {
    sound.playGameClear();
    DOM.result.emoji.innerText = '🌸';
    DOM.result.title.innerText = '연습을 완료했어요!';
    DOM.result.subtitle.innerText = '차근차근 연습하면 완벽한 히어로가 될 수 있어요!';
    DOM.result.leftLabel.innerText = '연습한 문제 수';
    DOM.result.score.innerText = `${gameState.currentQuestionIndex}개`;
    DOM.result.rightLabel.innerText = '정답률';
    
    const correctCount = gameState.currentQuestionIndex - gameState.incorrectQuestions.length;
    const rate = gameState.currentQuestionIndex > 0 
      ? Math.round((correctCount / gameState.currentQuestionIndex) * 100) 
      : 100;
    DOM.result.accuracy.innerText = `${rate}%`;
  } 
  else if (gameState.currentMode === 'challenge') {
    const correctCount = gameState.totalQuestions - gameState.incorrectQuestions.length;
    if (correctCount === gameState.totalQuestions) {
      sound.playGameClear();
      DOM.result.emoji.innerText = '👑';
      DOM.result.title.innerText = '완벽한 백점 만점!';
      DOM.result.subtitle.innerText = '대단해요! 구구단 명예의 전당 등극 완료!';
      unlockBadge('perfect');
    } else if (correctCount >= 7) {
      sound.playGameClear();
      DOM.result.emoji.innerText = '🦁';
      DOM.result.title.innerText = '정말 훌륭해요!';
      DOM.result.subtitle.innerText = '조금만 더 노력하면 백점 마스터가 될 수 있어요!';
    } else {
      sound.playGameOver();
      DOM.result.emoji.innerText = '🐱';
      DOM.result.title.innerText = '다음엔 더 잘할 수 있어요!';
      DOM.result.subtitle.innerText = '틀린 문제를 다시 공부하며 연습 모드에서 충전해봐요!';
    }
    
    DOM.result.leftLabel.innerText = '최종 점수';
    DOM.result.score.innerText = `${gameState.score}점`;
    DOM.result.rightLabel.innerText = '맞춘 개수';
    DOM.result.accuracy.innerText = `${correctCount} / ${gameState.totalQuestions}`;
  } 
  else if (gameState.currentMode === 'timeattack') {
    sound.playGameClear();
    DOM.result.emoji.innerText = '⚡';
    DOM.result.title.innerText = '시간 초과! 타임아웃!';
    DOM.result.subtitle.innerText = '짧은 시간 동안 놀라운 활약이었어요!';
    DOM.result.leftLabel.innerText = '최종 점수';
    DOM.result.score.innerText = `${gameState.score}점`;
    DOM.result.rightLabel.innerText = '최대 콤보 수';
    DOM.result.accuracy.innerText = `${gameState.maxCombo} COMBO`;
  }

  // 1개라도 맞췄을 때 싹배지 제공
  const actualCorrect = gameState.currentQuestionIndex - gameState.incorrectQuestions.length;
  if (actualCorrect > 0) {
    unlockBadge('first');
  }

  // 오답 노트 렌더링
  renderIncorrectNotes();

  // 배지 잠금해제 시각 효과 반영
  renderBadgesGrid();

  showScreen('result');
}

// ==========================================
// 6. 배지 및 오답 데이터 저장/관리
// ==========================================

// --- 배지 실시간 언락 체크 ---
function checkImmediateBadges(timeTaken) {
  // 1. 번개 영웅 배지 (3초 이내 맞췄을 시)
  if (timeTaken <= 3 && !gameState.isSpeedyUnlockedThisRun) {
    unlockBadge('speedy');
    gameState.isSpeedyUnlockedThisRun = true;
  }
  
  // 2. 콤보 대왕 배지 (5콤보 달성 시)
  if (gameState.combo >= 5) {
    unlockBadge('combo');
  }
}

// --- 배지 해제 함수 ---
function unlockBadge(badgeKey) {
  if (!gameState.unlockedBadges.includes(badgeKey)) {
    gameState.unlockedBadges.push(badgeKey);
    localStorage.setItem('gugudan_badges', JSON.stringify(gameState.unlockedBadges));
    
    // 조용히 파티클 폭죽으로 축하
    effects.spawnExplosion();
  }
}

// --- 결과창 배지 목록 갱신 ---
function renderBadgesGrid() {
  Object.keys(BADGES).forEach(key => {
    const badgeElement = document.getElementById(BADGES[key].id);
    if (gameState.unlockedBadges.includes(key)) {
      badgeElement.classList.add('unlocked');
    } else {
      badgeElement.classList.remove('unlocked');
    }
  });
}

// --- 오답 노트 동적 렌더링 ---
function renderIncorrectNotes() {
  DOM.result.incorrectList.innerHTML = '';
  
  if (gameState.incorrectQuestions.length > 0) {
    DOM.result.incorrectSection.style.display = 'block';
    DOM.result.incorrectCount.innerText = gameState.incorrectQuestions.length;
    
    // 접힌 상태 초기화
    DOM.result.incorrectList.classList.remove('open');
    DOM.result.btnToggleIncorrect.innerHTML = `📝 틀린 문제 확인하기 (<span id="incorrect-count">${gameState.incorrectQuestions.length}</span>) ▾`;

    gameState.incorrectQuestions.forEach(item => {
      const row = document.createElement('div');
      row.className = 'incorrect-item';
      
      row.innerHTML = `
        <span class="incorrect-formula">${item.num1} × ${item.num2} = <span class="correct-indicator">${item.correct}</span></span>
        <span class="incorrect-answers">내 답: ${item.yours}</span>
      `;
      DOM.result.incorrectList.appendChild(row);
    });
  } else {
    DOM.result.incorrectSection.style.display = 'none';
  }
}

// ==========================================
// 7. 온스크린 키패드 & 키보드 핸들링
// ==========================================
function handleInput(val) {
  sound.playClick();

  if (val === 'clear') {
    gameState.currentAnswer = '';
    DOM.game.answerField.value = '';
    DOM.game.answerField.placeholder = '?';
  } else if (val === 'enter') {
    submitAnswer();
  } else {
    // 세자리 수 까지만 입력 방지
    if (gameState.currentAnswer.length >= 3) return;
    gameState.currentAnswer += val;
    DOM.game.answerField.value = gameState.currentAnswer;
  }
}

// --- 하드웨어 물리 키보드 매핑 ---
function setupKeyboardEvents() {
  document.addEventListener('keydown', (e) => {
    // 게임 화면이 활성화된 상태에서만 키 입력 접수
    if (!DOM.screens.game.classList.contains('active')) return;

    if (e.key >= '0' && e.key <= '9') {
      handleInput(e.key);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      handleInput('clear');
    } else if (e.key === 'Enter') {
      handleInput('enter');
    }
  });
}

// ==========================================
// 8. 이벤트 바인딩 및 앱 초기화
// ==========================================
function initApp() {
  // 1. Canvas 이펙트 코어 시작
  effects = new EffectManager(DOM.canvas);

  // 2. 이전 설정 불러오기
  const savedTheme = localStorage.getItem('gugudan_theme') || 'pink';
  setTheme(savedTheme);

  // 3. 메인 화면: 게임 모드 연결
  DOM.mainMenu.btnPractice.addEventListener('click', () => {
    sound.playClick();
    // 세팅 화면으로 이동
    // 연습모드에서 기존 선택 리셋
    document.querySelectorAll('.gugu-btn').forEach(btn => btn.classList.remove('selected'));
    gameState.selectedDans = [];
    showScreen('setup');
  });

  DOM.mainMenu.btnChallenge.addEventListener('click', () => {
    sound.playClick();
    startGame('challenge');
  });

  DOM.mainMenu.btnTimeattack.addEventListener('click', () => {
    sound.playClick();
    startGame('timeattack');
  });

  // 4. 세팅 화면: 단수 토글 선택 처리
  DOM.setup.grid.addEventListener('click', (e) => {
    if (e.target.classList.contains('gugu-btn')) {
      sound.playClick();
      const dan = parseInt(e.target.dataset.dan, 10);
      
      if (gameState.selectedDans.includes(dan)) {
        gameState.selectedDans = gameState.selectedDans.filter(d => d !== dan);
        e.target.classList.remove('selected');
      } else {
        gameState.selectedDans.push(dan);
        e.target.classList.add('selected');
      }
    }
  });

  DOM.setup.btnStart.addEventListener('click', () => {
    sound.playClick();
    startGame('practice');
  });

  DOM.setup.btnBack.addEventListener('click', () => {
    sound.playClick();
    showScreen('main');
  });

  // 5. 게임 화면: 키패드 연결
  document.querySelectorAll('.keypad .key-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.val;
      handleInput(val);
    });
  });

  DOM.game.btnQuit.addEventListener('click', () => {
    sound.playClick();
    clearInterval(gameState.timerInterval);
    showScreen('main');
  });

  // 6. 결과 화면: 버튼 연동
  DOM.result.btnToggleIncorrect.addEventListener('click', () => {
    sound.playClick();
    const isOpened = DOM.result.incorrectList.classList.toggle('open');
    if (isOpened) {
      DOM.result.btnToggleIncorrect.innerHTML = `📝 틀린 문제 확인하기 (<span id="incorrect-count">${gameState.incorrectQuestions.length}</span>) ▴`;
    } else {
      DOM.result.btnToggleIncorrect.innerHTML = `📝 틀린 문제 확인하기 (<span id="incorrect-count">${gameState.incorrectQuestions.length}</span>) ▾`;
    }
  });

  DOM.result.btnRestart.addEventListener('click', () => {
    sound.playClick();
    if (gameState.currentMode === 'practice') {
      showScreen('setup');
    } else {
      startGame(gameState.currentMode);
    }
  });

  DOM.result.btnHome.addEventListener('click', () => {
    sound.playClick();
    showScreen('main');
  });

  // 7. 테마 변경 버튼 매핑
  DOM.themeDots.pink.addEventListener('click', () => { sound.playClick(); setTheme('pink'); });
  DOM.themeDots.blue.addEventListener('click', () => { sound.playClick(); setTheme('blue'); });
  DOM.themeDots.mint.addEventListener('click', () => { sound.playClick(); setTheme('mint'); });

  // 8. 하드웨어 키보드 리스너 활성화
  setupKeyboardEvents();

  // 최초 로딩 시 메인 화면 보이기
  showScreen('main');
}

// 브라우저 돔 로딩 완료 시 구동
document.addEventListener('DOMContentLoaded', initApp);
