from flask import Flask, render_template, request, jsonify
from zxcvbn import zxcvbn
import re
import math

app = Flask(__name__)

# Load common password words into a set for quick checks
with open("common_passwords.txt", "r", encoding="utf-8") as f:
    COMMON = set(line.strip().lower() for line in f if line.strip())


def simple_score(password: str) -> dict:
    """
    Stricter scoring + user-friendly feedback
    - Penalizes sequences, repeated characters, and dictionary words.
    - Encourages length and character variety.
    - Returns easy-to-understand feedback.
    """
    if not password:
        return {
            "score": 0,
            "strength": "Very Weak",
            "feedback": "Please enter a password to analyze.",
            "entropy": 0
        }

    suggestions = []
    score = 0
    length = len(password)
    lowered = password.lower()

    # --- Length contribution ---
    if length >= 16:
        score += 20
    elif length >= 12:
        score += 12
    elif length >= 8:
        score += 6
    else:
        suggestions.append("Make it longer (at least 8 characters).")

    # --- Character variety ---
    has_lower = bool(re.search(r"[a-z]", password))
    has_upper = bool(re.search(r"[A-Z]", password))
    has_digit = bool(re.search(r"\d", password))
    has_symbol = bool(re.search(r"[^\w\s]", password))
    variety = sum([has_lower, has_upper, has_digit, has_symbol])

    if variety >= 3:
        score += 30
    elif variety == 2:
        score += 15
        suggestions.append("Add more character types (uppercase/lowercase/numbers/symbols).")
    else:
        suggestions.append("Use at least 3 types of characters (upper, lower, digits, symbols).")

    # --- Strong penalties ---
    if lowered in COMMON:
        score -= 40
        suggestions.append("This password is too common. Try something unique.")

    if re.search(r'(.{2,})\1{2,}', password):
        score -= 20
        suggestions.append("Avoid repeating the same pattern (like 'abcabc').")

    if re.search(r"(.)\1\1", password):
        score -= 10
        suggestions.append("Avoid repeating characters like 'aaa' or '111'.")

    def has_sequence(s):
        if len(s) < 4:
            return False
        seq_count = 1
        for i in range(1, len(s)):
            if ord(s[i]) == ord(s[i - 1]) + 1:
                seq_count += 1
            else:
                if seq_count >= 4:
                    return True
                seq_count = 1
        return seq_count >= 4

    if has_sequence(lowered):
        score -= 25
        suggestions.append("Avoid long sequences like 'abcd' or '1234'.")

    keyboard_patterns = ['qwerty', 'asdf', 'zxcv', 'qaz', '1q2w']
    if any(p in lowered for p in keyboard_patterns):
        score -= 20
        suggestions.append("Avoid keyboard patterns like 'qwerty' or 'asdf'.")

    for word in COMMON:
        if len(word) >= 4 and word in lowered:
            score -= 15
            suggestions.append(f"Avoid using common words like '{word}'.")
            break

    # --- Entropy estimation ---
    pool = 0
    if has_lower: pool += 26
    if has_upper: pool += 26
    if has_digit: pool += 10
    if has_symbol: pool += 33
    entropy = length * math.log2(pool) if pool > 0 else 0

    if variety >= 3:
        if entropy >= 80:
            score += 35
        elif entropy >= 60:
            score += 20
        elif entropy >= 40:
            score += 10
    else:
        if entropy >= 80:
            score += 10

    # Final bounds
    score = max(0, min(100, score))

    # --- Strength labels ---
    if score < 30:
        strength = "Very Weak"
    elif score < 55:
        strength = "Weak"
    elif score < 75:
        strength = "Moderate"
    elif score < 90:
        strength = "Strong"
    else:
        strength = "Very Strong"

    # --- Feedback ---
    if score > 85:
        feedback = "Excellent! This is a very strong password."
    elif score > 60:
        feedback = "Good, but you can make it even stronger by adding more variety."
    else:
        feedback = " ".join(suggestions) or "Try mixing upper/lowercase letters, numbers, and symbols."

    feedback = feedback.strip()

    return {
        "score": int(score),
        "strength": strength,
        "feedback": feedback,
        "entropy": round(entropy, 1)
    }


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/analyze", methods=["POST"])
def analyze():
    """Accepts JSON: { "password": "..." } and returns a user-friendly analysis."""
    data = request.get_json() or {}
    password = data.get("password", "")

    try:
        zx = zxcvbn(password) if password else {}
    except Exception:
        zx = {}

    simple = simple_score(password)

    if zx:
        zx_score = int((zx.get("score", 0) / 4) * 100)
        zx_feedback = zx.get("feedback", {})
        feedback = simple["feedback"]
        if zx_feedback.get("warning"):
            feedback += " " + zx_feedback["warning"]
        if zx_feedback.get("suggestions"):
            feedback += " " + " ".join(zx_feedback["suggestions"])
        feedback = feedback.strip()

        result = {
            "score": zx_score,
            "strength": ("Very Weak", "Weak", "Moderate", "Strong", "Very Strong")[min(4, zx.get("score", 0))],
            "feedback": feedback or "Good password.",
            "entropy": zx.get("entropy", simple.get("entropy")),
            "method": "zxcvbn + simple"
        }
    else:
        result = simple
        result["method"] = "simple"

    return jsonify(result)


if __name__ == "__main__":
    app.run(debug=True)
