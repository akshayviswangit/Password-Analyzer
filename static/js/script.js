// Utility: shorten query selector
const $ = (sel) => document.querySelector(sel);

// DOM elements
const pwInput = $('#password');
const toggleBtn = $('#toggle');
const copyBtn = $('#copy');
const meterFill = $('#meter-fill');
const scoreLabel = $('#score-label');
const scoreValue = $('#score-value');
const terminalOutput = $('#terminal-output');
const details = $('#details');
const circleBar = $('#circle-bar');
const circleText = $('#circle-text');

let lastAnalysis = null;

function clientEstimate(password) {
  if (!password) return {score: 0, label: 'Empty', suggestions: ['Type a password to analyze.']};

  let score = 0;
  const suggestions = [];
  const length = password.length;
  const lowered = password.toLowerCase();

  // length: conservative
  if (length >= 16) score += 20;
  else if (length >= 12) score += 12;
  else if (length >= 8) score += 6;
  else suggestions.push("Make it longer (8+ characters).");

  // variety
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^\w\s]/.test(password);
  const variety = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;

  if (variety >= 3) score += 30;
  else if (variety == 2) { score += 15; suggestions.push("Add another character type (upper, digits, or symbols)."); }
  else { suggestions.push("Use at least 3 character types (upper, lower, digits, symbols)."); }

  // repeated patterns
  if (/(.{2,})\1{2,}/.test(password)) {
    score -= 20;
    suggestions.push("Avoid repeated patterns like 'abcabc' or '121212'.");
  }

  if (/(.)\1\1/.test(password)) {
    score -= 10;
    suggestions.push("Avoid repeated characters like 'aaa'.");
  }

  // sequence detection (abcde / 12345)
  function hasSequence(s) {
    if (s.length < 4) return false;
    let count = 1;
    for (let i = 1; i < s.length; i++) {
      if (s.charCodeAt(i) === s.charCodeAt(i-1) + 1) count++;
      else { if (count >= 4) return true; count = 1; }
    }
    return count >= 4;
  }
  if (hasSequence(lowered)) {
    score -= 25;
    suggestions.push("Avoid obvious sequences like 'abcd' or '1234'.");
  }

  // keyboard patterns
  const keyboardPatterns = ['qwerty','asdf','zxcv','qaz','1q2w'];
  if (keyboardPatterns.some(p => lowered.includes(p))) {
    score -= 20;
    suggestions.push("Avoid keyboard patterns like 'qwerty'.");
  }

  // dictionary check: small client-side list for quick warning (not exhaustive)
  const common = ['password','123456','qwerty','letmein','admin','welcome','iloveyou','monkey','abc123'];
  for (let w of common) {
    if (w.length >= 4 && lowered.includes(w)) {
      score -= 15;
      suggestions.push("Contains common word/phrase — avoid dictionary words.");
      break;
    }
  }

  // entropy estimate
  let pool = 0;
  if (hasLower) pool += 26;
  if (hasUpper) pool += 26;
  if (hasDigit) pool += 10;
  if (hasSymbol) pool += 33;
  let entropy = 0;
  if (pool) entropy = length * Math.log2(pool);

  if (variety >= 3) {
    if (entropy >= 80) score += 35;
    else if (entropy >= 60) score += 20;
    else if (entropy >= 40) score += 10;
  } else {
    if (entropy >= 80) score += 10;
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let label = 'Weak';
  if (score < 30) label = 'Weak';
  else if (score < 55) label = 'Medium';
  else if (score < 75) label = 'Strong';
  else label = 'Very Strong';

  // friendly suggestion: long but low variety
  if (score < 60 && length >= 12 && variety < 3) {
    suggestions.push("It's long but still predictable — add numbers/symbols/mixed-case.");
  }

  if (suggestions.length === 0) suggestions.push("Nice — consider using a passphrase (3+ random words).");

  return {score, label, suggestions, entropy: Math.round(entropy*10)/10};
}


function updateUI(result, source="client") {
  const s = result.score || 0;
  const strength = result.strength || result.label || '—';
  const feedback = result.feedback || (result.suggestions ? result.suggestions.join(' ') : 'No suggestions.');

  // Update bar
  meterFill.style.width = s + '%';

  // Color based on strength
  if (s < 30) meterFill.style.backgroundColor = '#ff4d4d';       // red
  else if (s < 55) meterFill.style.backgroundColor = '#ffb84d';  // orange
  else if (s < 75) meterFill.style.backgroundColor = '#ffff4d';  // yellow
  else meterFill.style.backgroundColor = '#4dff88';              // green

  scoreLabel.textContent = `Strength: ${strength} (${source})`;
  scoreValue.textContent = s + '%';

  // Circle visualization
  circleBar.setAttribute('stroke-dasharray', `${s}, 100`);
  circleText.textContent = s + '%';

  // Terminal-style suggestions
  terminalOutput.innerHTML = feedback
    .split('. ')
    .map(f => `- ${f.trim()}`)
    .join('<br>');

  // Raw details (optional for debug)
  details.textContent = JSON.stringify(result, null, 2);
}


// Ask server to analyze (POST /api/analyze)
async function analyzeServer(password) {
  try {
    // For demo, we send the typed password. In production, never do this.
    const resp = await fetch('/api/analyze', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({password})
    });
    if (!resp.ok) {
      console.error('Server returned error', resp.status);
      return null;
    }
    const data = await resp.json();
    return data;
  } catch (err) {
    console.error('Fetch error', err);
    return null;
  }
}

// Live analyze on input
let debounceTimer = null;
pwInput.addEventListener('input', (e) => {
  const pw = e.target.value;
  // 1) immediate client estimate
  const client = clientEstimate(pw);
  updateUI(client, "client");

  // 2) debounce sending to server (so we don't spam)
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(async () => {
    const server = await analyzeServer(pw);
    if (server) {
      updateUI(server, server.method || "server");
      lastAnalysis = server;
    }
  }, 450); // short delay, still interactive
});

// Enter key triggers analysis (same as input)
pwInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    // Force server analysis immediately
    if (debounceTimer) clearTimeout(debounceTimer);
    analyzeServer(pwInput.value).then(server => {
      if (server) updateUI(server, server.method || 'server');
    });
  }
});

// Toggle show/hide password
toggleBtn.addEventListener('click', () => {
  if (pwInput.type === 'password') {
    pwInput.type = 'text';
    toggleBtn.textContent = 'Hide';
  } else {
    pwInput.type = 'password';
    toggleBtn.textContent = 'Show';
  }
});

// Copy password or last result (copy password is demo)
copyBtn.addEventListener('click', async () => {
  const text = pwInput.value || (lastAnalysis ? JSON.stringify(lastAnalysis) : '');
  try {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = 'Copied';
    setTimeout(() => copyBtn.textContent = 'Copy', 1200);
  } catch (err) {
    console.error('Clipboard error', err);
    copyBtn.textContent = 'Err';
    setTimeout(() => copyBtn.textContent = 'Copy', 1200);
  }
});



// Initialize default UI
updateUI({score:0, label:'—', suggestions:['Type a password to begin.']}, "idle");
