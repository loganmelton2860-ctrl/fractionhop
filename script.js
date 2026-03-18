const board = document.getElementById("game-board");
const viewport = document.getElementById("game-viewport");
const currentProblem = document.getElementById("current-problem");
const message = document.getElementById("message");
const scoreEl = document.getElementById("score");
const livesEl = document.getElementById("lives");
const laneEl = document.getElementById("lane");
const restartButton = document.getElementById("restart-button");
const controlButtons = document.querySelectorAll("[data-move]");
const swipeThreshold = 24;

const laneHeight = 66;
let boardWidth = 760;
let playerSize = 42;
let startX = 360;
const totalSeedProblems = 10000;
const visibleLaneCount = 5;
const padTrackPadding = 180;
const maxLives = 3;

let state = {
  covered: 0,
  lives: maxLives,
  currentLane: 0,
  locked: false,
  gameOver: false
};

const player = {
  x: startX,
  y: 0,
  targetX: startX,
  targetY: 0
};

const problemPool = [];
const laneModels = [];
const laneElements = new Map();
const padElements = new Map();
const dividerElements = new Map();
let safeLaneElement = null;
let transitionTimer = null;

function shuffle(array) {
  const clone = [...array];
  for (let index = clone.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [clone[index], clone[swapIndex]] = [clone[swapIndex], clone[index]];
  }
  return clone;
}

function fractionMarkup(numerator, denominator) {
  return `<span class="frac"><span class="top">${numerator}</span><span class="bar"></span><span class="bottom">${denominator}</span></span>`;
}

function renderMath(text) {
  const tokens = text.split(" ");
  const html = [];

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const next = tokens[index + 1];

    if (/^\d+$/.test(token) && next && /^\d+\/\d+$/.test(next)) {
      const [numerator, denominator] = next.split("/");
      html.push(
        `<span class="mixed"><span class="whole">${token}</span>${fractionMarkup(numerator, denominator)}</span>`
      );
      index += 1;
      continue;
    }

    if (/^\d+\/\d+$/.test(token)) {
      const [numerator, denominator] = token.split("/");
      html.push(fractionMarkup(numerator, denominator));
      continue;
    }

    html.push(`<span class="operator">${token}</span>`);
  }

  return `<span class="math">${html.join(" ")}</span>`;
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    [x, y] = [y, x % y];
  }
  return x || 1;
}

function lcm(a, b) {
  return Math.abs(a * b) / gcd(a, b);
}

function reduceFraction(numerator, denominator) {
  const divisor = gcd(numerator, denominator);
  return {
    numerator: numerator / divisor,
    denominator: denominator / divisor
  };
}

function fractionToString(numerator, denominator) {
  const reduced = reduceFraction(numerator, denominator);
  const whole = Math.floor(reduced.numerator / reduced.denominator);
  const remainder = reduced.numerator % reduced.denominator;

  if (remainder === 0) {
    return String(whole);
  }
  if (whole === 0) {
    return `${remainder}/${reduced.denominator}`;
  }
  return `${whole} ${remainder}/${reduced.denominator}`;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomChoice(values) {
  return values[Math.floor(Math.random() * values.length)];
}

function makeProblem(leftNumerator, leftDenominator, operator, rightNumerator, rightDenominator, difficulty) {
  const commonDenominator = lcm(leftDenominator, rightDenominator);
  const scaledLeft = leftNumerator * (commonDenominator / leftDenominator);
  const scaledRight = rightNumerator * (commonDenominator / rightDenominator);
  const resultNumerator = operator === "+"
    ? scaledLeft + scaledRight
    : scaledLeft - scaledRight;
  const result = reduceFraction(resultNumerator, commonDenominator);
  const answer = fractionToString(result.numerator, result.denominator);
  const prompt = `${fractionToString(leftNumerator, leftDenominator)} ${operator} ${fractionToString(rightNumerator, rightDenominator)}`;
  return {
    prompt,
    answer,
    difficulty,
    answerFraction: result
  };
}

function createDecoys(problem) {
  const { numerator, denominator } = problem.answerFraction;
  const candidates = new Set();
  const whole = Math.floor(numerator / denominator);
  const remainder = numerator % denominator;

  const addCandidate = (candidateNumerator, candidateDenominator) => {
    if (candidateNumerator <= 0 || candidateDenominator <= 0) {
      return;
    }
    const text = fractionToString(candidateNumerator, candidateDenominator);
    if (text !== problem.answer) {
      candidates.add(text);
    }
  };

  addCandidate(numerator + 1, denominator);
  addCandidate(Math.max(1, numerator - 1), denominator);
  addCandidate(numerator, denominator + 1);
  addCandidate(numerator + denominator, denominator);
  if (whole > 0 && remainder > 0) {
    addCandidate((whole * denominator) + Math.max(1, remainder - 1), denominator);
  }

  while (candidates.size < 2) {
    addCandidate(numerator + randomInt(1, 3), denominator + randomInt(0, 2));
  }

  return shuffle([problem.answer, ...Array.from(candidates).slice(0, 2)]);
}

function createSpacingPattern(count, totalSpan) {
  const base = totalSpan / count;
  const jitterRange = Math.min(36, Math.max(14, Math.round(base * 0.18)));
  const spacings = [];

  for (let index = 0; index < count; index += 1) {
    const jitter = randomInt(-jitterRange, jitterRange);
    spacings.push(base + jitter);
  }

  const actualTotal = spacings.reduce((sum, value) => sum + value, 0);
  const correction = (totalSpan - actualTotal) / count;

  return spacings.map((value) => Math.max(150, value + correction));
}

function generateLevel1() {
  const denominator = randomInt(3, 10);
  const left = randomInt(1, denominator - 2);
  const right = randomInt(1, denominator - left - 1);
  const operator = Math.random() < 0.5 ? "+" : "-";

  if (operator === "+") {
    return makeProblem(left, denominator, "+", right, denominator, 1);
  }

  return makeProblem(left + right, denominator, "-", right, denominator, 1);
}

function generateLevel2() {
  const denominator = randomInt(3, 12);
  const left = randomInt(1, denominator - 1);
  const right = randomInt(Math.max(1, denominator - left), denominator - 1);
  return makeProblem(left, denominator, "+", right, denominator, 2);
}

function generateLevel3() {
  const denominator = randomInt(3, 12);
  const wholeLeft = randomInt(1, 5);
  const wholeRight = randomInt(0, wholeLeft - 1);
  const leftPart = randomInt(1, denominator - 2);
  const rightPart = randomInt(leftPart + 1, denominator - 1);
  const leftImproper = (wholeLeft * denominator) + leftPart;
  const rightImproper = (wholeRight * denominator) + rightPart;
  return makeProblem(leftImproper, denominator, "-", rightImproper, denominator, 3);
}

function generateLevel4() {
  const baseDenominator = randomChoice([2, 3, 4, 5, 6]);
  const leftDenominator = baseDenominator;
  const rightDenominator = baseDenominator * 2;
  const operator = Math.random() < 0.5 ? "+" : "-";
  const left = randomInt(1, leftDenominator - 1);
  const right = randomInt(1, rightDenominator - 1);

  if (operator === "+") {
    const scaledLeft = left * 2;
    const maxRight = Math.max(1, rightDenominator - scaledLeft - 1);
    return makeProblem(left, leftDenominator, "+", Math.min(right, maxRight), rightDenominator, 4);
  }

  const scaledLeft = left * 2;
  const safeRight = Math.min(right, Math.max(1, scaledLeft - 1));
  return makeProblem(left, leftDenominator, "-", safeRight, rightDenominator, 4);
}

function generateLevel5() {
  const denominatorA = randomChoice([3, 4, 5, 6, 8, 10, 12]);
  const denominatorB = randomChoice([4, 5, 6, 8, 9, 10, 12]);
  const commonDenominator = lcm(denominatorA, denominatorB);
  const operator = Math.random() < 0.5 ? "+" : "-";

  if (operator === "+") {
    const leftScaled = randomInt(1, commonDenominator - 1);
    const rightScaled = randomInt(Math.max(1, commonDenominator - leftScaled), commonDenominator - 1);
    const leftNumerator = leftScaled / (commonDenominator / denominatorA);
    const rightNumerator = rightScaled / (commonDenominator / denominatorB);
    if (Number.isInteger(leftNumerator) && Number.isInteger(rightNumerator)) {
      return makeProblem(leftNumerator, denominatorA, "+", rightNumerator, denominatorB, 5);
    }
    return generateLevel5();
  }

  const wholeLeft = randomInt(1, 4);
  const wholeRight = randomInt(0, wholeLeft - 1);
  const leftFractionScaled = randomInt(1, commonDenominator - 2);
  const rightFractionScaled = randomInt(leftFractionScaled + 1, commonDenominator - 1);
  const leftNumerator = leftFractionScaled / (commonDenominator / denominatorA);
  const rightNumerator = rightFractionScaled / (commonDenominator / denominatorB);
  if (!Number.isInteger(leftNumerator) || !Number.isInteger(rightNumerator)) {
    return generateLevel5();
  }
  const leftImproper = (wholeLeft * denominatorA) + leftNumerator;
  const rightImproper = (wholeRight * denominatorB) + rightNumerator;
  if ((leftImproper / denominatorA) <= (rightImproper / denominatorB)) {
    return generateLevel5();
  }
  return makeProblem(leftImproper, denominatorA, "-", rightImproper, denominatorB, 5);
}

function difficultyForLane(index) {
  if (index < 2) {
    return 1;
  }
  if (index < 6) {
    return 2;
  }
  if (index < 10) {
    return randomChoice([2, 3]);
  }
  if (index < 14) {
    return randomChoice([3, 4]);
  }
  if (index < 18) {
    return randomChoice([3, 4, 5]);
  }
  return randomChoice([4, 5]);
}

function generateProblemForLane(index) {
  const difficulty = difficultyForLane(index);
  let problem;

  if (difficulty === 1) {
    problem = generateLevel1();
  } else if (difficulty === 2) {
    problem = generateLevel2();
  } else if (difficulty === 3) {
    problem = generateLevel3();
  } else if (difficulty === 4) {
    problem = generateLevel4();
  } else {
    problem = generateLevel5();
  }

  problem.options = createDecoys(problem);
  return problem;
}

function ensureProblems(count) {
  while (problemPool.length < count) {
    problemPool.push(generateProblemForLane(problemPool.length));
  }
}

function rowTop(rowIndex) {
  return (visibleLaneCount - rowIndex - 1) * laneHeight;
}

function rowPlayerY(rowIndex) {
  return rowTop(rowIndex) + ((laneHeight - playerSize) / 2);
}

function createPlayer() {
  const playerEl = document.createElement("div");
  playerEl.id = "player";
  playerEl.className = "player";
  board.appendChild(playerEl);
  return playerEl;
}

const playerEl = createPlayer();

function measureBoard() {
  boardWidth = Math.max(320, Math.round(viewport.clientWidth || board.clientWidth || 760));
  playerSize = window.innerWidth <= 560 ? 34 : 42;
  startX = Math.max(0, Math.round((boardWidth - playerSize) / 2));
  board.style.height = `${visibleLaneCount * laneHeight}px`;
}

function renderPlayer() {
  player.x += (player.targetX - player.x) * 0.35;
  player.y += (player.targetY - player.y) * 0.35;
  playerEl.style.left = `${player.x}px`;
  playerEl.style.top = `${player.y}px`;
}

function updateHud() {
  scoreEl.textContent = String(state.covered);
  livesEl.textContent = String(state.lives);
  ensureProblems(state.currentLane + 1);
  laneEl.textContent = `L${problemPool[state.currentLane].difficulty}`;
  currentProblem.innerHTML = `${renderMath(problemPool[state.currentLane].prompt)} <span class="operator">= ?</span>`;
}

function setMessage(text) {
  message.textContent = text;
}

function resetPlayerPosition() {
  player.targetX = startX;
  player.targetY = rowPlayerY(0);
}

function clearTransitionClasses() {
  playerEl.classList.remove("player-advance", "player-retreat");
  viewport.classList.remove("flash-fail");
}

function animateLaneShift(direction) {
  clearTransitionClasses();

  if (transitionTimer) {
    window.clearTimeout(transitionTimer);
  }

  if (direction === "forward") {
    playerEl.classList.add("player-advance");
  } else {
    playerEl.classList.add("player-retreat");
    viewport.classList.add("flash-fail");
  }

  transitionTimer = window.setTimeout(() => {
    clearTransitionClasses();
    transitionTimer = null;
  }, 380);
}

function highlightPad(pad, className) {
  pad.element.classList.add(className);
  window.setTimeout(() => {
    pad.element.classList.remove(className);
  }, 400);
}

function handleCorrect(pad) {
  state.locked = true;
  state.covered += 1;
  highlightPad(pad, "hit-right");
  setMessage(`Nice hop. ${problemPool[state.currentLane].prompt} = ${problemPool[state.currentLane].answer}.`);
  animateLaneShift("forward");
  state.currentLane += 1;
  ensureProblems(state.currentLane + 5);
  rebuildVisibleLanes();
  player.x = player.targetX;
  player.y = rowPlayerY(0);
  player.targetY = rowPlayerY(0);
  updateHud();

  window.setTimeout(() => {
    state.locked = false;
  }, 250);
}

function handleWrong(pad) {
  state.locked = true;
  state.lives -= 1;
  highlightPad(pad, "hit-wrong");
  animateLaneShift("back");

  if (state.currentLane > 0) {
    state.currentLane -= 1;
    state.covered = Math.max(0, state.covered - 1);
  }

  if (state.lives <= 0) {
    state.lives = maxLives;
  }

  setMessage("Wrong ship. You dropped back one lane.");
  rebuildVisibleLanes();
  player.x = startX;
  player.y = rowPlayerY(0);
  resetPlayerPosition();
  updateHud();
  window.setTimeout(() => {
    state.locked = false;
  }, 500);
}

function checkLaneCollision() {
  if (state.locked || state.gameOver) {
    return;
  }

  const inCurrentLane = Math.abs(player.targetY - rowPlayerY(1)) <= 4;

  if (!inCurrentLane) {
    return;
  }

  const playerCenterX = player.targetX + (playerSize / 2);
  const currentLaneModel = laneModels.find((lane) => lane.slot === 1);
  if (!currentLaneModel) {
    return;
  }

  const collidedPad = currentLaneModel.pads.find((pad) => {
    return playerCenterX >= pad.x
      && playerCenterX >= pad.x
      && playerCenterX <= pad.x + pad.width;
  });

  if (!collidedPad) {
    state.lives -= 1;
    animateLaneShift("back");
    if (state.currentLane > 0) {
      state.currentLane -= 1;
      state.covered = Math.max(0, state.covered - 1);
    }
    if (state.lives <= 0) {
      state.lives = maxLives;
    }
    state.locked = true;
    setMessage("You landed in open space and dropped back one lane.");
    rebuildVisibleLanes();
    player.x = startX;
    player.y = rowPlayerY(0);
    resetPlayerPosition();
    updateHud();
    window.setTimeout(() => {
      state.locked = false;
    }, 500);
    return;
  }

  if (collidedPad.correct) {
    handleCorrect(collidedPad);
  } else {
    handleWrong(collidedPad);
  }
}

function movePlayer(dx, dy) {
  if (state.locked || state.gameOver) {
    return;
  }

  const nextX = Math.max(0, Math.min(boardWidth - playerSize, player.targetX + dx));
  const nextY = Math.max(rowPlayerY(visibleLaneCount - 1), Math.min(rowPlayerY(0), player.targetY + dy));
  player.targetX = nextX;
  player.targetY = nextY;
  checkLaneCollision();
}

function moveByDirection(direction) {
  if (direction === "up") {
    movePlayer(0, -laneHeight);
  } else if (direction === "down") {
    movePlayer(0, laneHeight);
  } else if (direction === "left") {
    movePlayer(-(boardWidth <= 560 ? 44 : 55), 0);
  } else if (direction === "right") {
    movePlayer(boardWidth <= 560 ? 44 : 55, 0);
  }
}

function visibleSlotForLaneIndex(index) {
  return index - state.currentLane + 1;
}

function buildLaneModel(laneIndex) {
  ensureProblems(laneIndex + 1);
  const problem = problemPool[laneIndex];
  const slot = visibleSlotForLaneIndex(laneIndex);
  const laneTop = rowTop(slot);
  const width = boardWidth <= 560 ? 118 : 144;
  const height = boardWidth <= 560 ? 54 : 60;
  const baseSpeed = 0.85 + (Math.min(laneIndex, 40) * 0.035);
  const laneVariance = randomInt(-25, 25) / 100;
  const speed = Math.max(0.55, baseSpeed + laneVariance);
  const span = boardWidth + padTrackPadding;
  const offset = Math.random() * span;
  const spacingPattern = createSpacingPattern(problem.options.length, span);
  let cursor = -padTrackPadding / 2;

  return {
    laneIndex,
    slot,
    laneTop,
    problem,
    offset,
    speed,
    span,
    pads: problem.options.map((option, optionIndex) => {
      const baseX = cursor;
      cursor += spacingPattern[optionIndex];
      return {
      text: option,
      correct: option === problem.answer,
      width,
      height,
      baseX,
      x: 0
      };
    })
  };
}

function clearLaneDom() {
  if (safeLaneElement) {
    safeLaneElement.remove();
    safeLaneElement = null;
  }
  laneElements.forEach((element) => element.remove());
  padElements.forEach((elements) => {
    elements.forEach((element) => element.remove());
  });
  dividerElements.forEach((element) => element.remove());
  laneElements.clear();
  padElements.clear();
  dividerElements.clear();
}

function rebuildVisibleLanes() {
  clearLaneDom();
  laneModels.length = 0;

  safeLaneElement = document.createElement("div");
  safeLaneElement.className = "safe-lane";
  safeLaneElement.style.top = `${rowTop(0)}px`;
  board.appendChild(safeLaneElement);

  for (let laneIndex = state.currentLane; laneIndex <= state.currentLane + 3; laneIndex += 1) {
    const slot = visibleSlotForLaneIndex(laneIndex);
    if (slot < 0 || slot >= visibleLaneCount) {
      continue;
    }

    const lane = buildLaneModel(laneIndex);
    laneModels.push(lane);

    const divider = document.createElement("div");
    divider.className = "lane-divider";
    divider.style.top = `${lane.laneTop}px`;
    board.appendChild(divider);
    dividerElements.set(laneIndex, divider);

    const label = document.createElement("div");
    label.className = "lane-problem";
    label.style.top = `${lane.laneTop + 6}px`;
    label.innerHTML = `Lane ${laneIndex + 1}: ${renderMath(lane.problem.prompt)} <span class="operator">= ?</span>`;
    if (laneIndex < state.currentLane) {
      label.classList.add("lane-past");
    }
    board.appendChild(label);
    laneElements.set(laneIndex, label);

    const pads = [];
    lane.pads.forEach((pad) => {
      const element = document.createElement("div");
      element.className = "answer-pad";
      element.innerHTML = renderMath(pad.text);
      element.style.top = `${lane.laneTop + 5}px`;
      board.appendChild(element);
      pad.element = element;
      pads.push(element);
    });
    padElements.set(laneIndex, pads);
  }
}

function renderPads() {
  laneModels.forEach((lane) => {
    lane.offset += lane.speed;
    if (lane.offset >= lane.span) {
      lane.offset = 0;
    }

    lane.pads.forEach((pad) => {
      let position = ((pad.baseX + lane.offset) % lane.span + lane.span) % lane.span;
      position -= padTrackPadding / 2;
      pad.x = position;
      pad.element.style.left = `${pad.x}px`;
    });
  });
}

function gameLoop() {
  renderPads();
  renderPlayer();
  window.requestAnimationFrame(gameLoop);
}

function resetGame() {
  state = {
    covered: 0,
    lives: maxLives,
    currentLane: 0,
    locked: false,
    gameOver: false
  };
  measureBoard();
  rebuildVisibleLanes();
  resetPlayerPosition();
  player.x = startX;
  player.y = rowPlayerY(0);
  updateHud();
  setMessage("Hop into the first answer pad to begin.");
}

function syncLayout() {
  const previousStartX = startX;
  measureBoard();
  if (!Number.isFinite(player.x)) {
    player.x = startX;
  }
  const delta = startX - previousStartX;
  player.x = Math.max(0, Math.min(boardWidth - playerSize, player.x + delta));
  player.targetX = Math.max(0, Math.min(boardWidth - playerSize, player.targetX + delta));
  rebuildVisibleLanes();
  updateHud();
}

document.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "w"].includes(key)) {
    event.preventDefault();
    moveByDirection("up");
  } else if (["arrowdown", "s"].includes(key)) {
    event.preventDefault();
    moveByDirection("down");
  } else if (["arrowleft", "a"].includes(key)) {
    event.preventDefault();
    moveByDirection("left");
  } else if (["arrowright", "d"].includes(key)) {
    event.preventDefault();
    moveByDirection("right");
  }
});

restartButton.addEventListener("click", resetGame);

controlButtons.forEach((button) => {
  const triggerMove = (event) => {
    event.preventDefault();
    moveByDirection(button.dataset.move);
  };
  button.addEventListener("pointerdown", triggerMove);
  button.addEventListener("touchstart", triggerMove, { passive: false });
});

let touchStartX = 0;
let touchStartY = 0;
let touchActive = false;

viewport.addEventListener("touchstart", (event) => {
  const touch = event.changedTouches[0];
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
  touchActive = true;
}, { passive: true });

viewport.addEventListener("touchend", (event) => {
  if (!touchActive) {
    return;
  }
  const touch = event.changedTouches[0];
  const dx = touch.clientX - touchStartX;
  const dy = touch.clientY - touchStartY;
  touchActive = false;

  if (Math.abs(dx) < swipeThreshold && Math.abs(dy) < swipeThreshold) {
    return;
  }

  if (Math.abs(dx) > Math.abs(dy)) {
    moveByDirection(dx > 0 ? "right" : "left");
  } else {
    moveByDirection(dy > 0 ? "down" : "up");
  }
}, { passive: true });

viewport.addEventListener("pointerdown", (event) => {
  touchStartX = event.clientX;
  touchStartY = event.clientY;
  touchActive = true;
});

viewport.addEventListener("pointerup", (event) => {
  if (!touchActive || event.pointerType === "mouse") {
    touchActive = false;
    return;
  }
  const dx = event.clientX - touchStartX;
  const dy = event.clientY - touchStartY;
  touchActive = false;

  if (Math.abs(dx) < swipeThreshold && Math.abs(dy) < swipeThreshold) {
    return;
  }

  if (Math.abs(dx) > Math.abs(dy)) {
    moveByDirection(dx > 0 ? "right" : "left");
  } else {
    moveByDirection(dy > 0 ? "down" : "up");
  }
});

window.addEventListener("resize", syncLayout);

ensureProblems(totalSeedProblems);
measureBoard();
rebuildVisibleLanes();
player.x = startX;
player.y = rowPlayerY(0);
updateHud();
resetPlayerPosition();
gameLoop();
