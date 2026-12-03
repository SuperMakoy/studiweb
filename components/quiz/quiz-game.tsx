"use client"

import { useReducer, useEffect } from "react"
import { createGameState, gameReducer, summarizeGame } from "@/lib/quiz/game-state.mjs"
import QuizResults from "./quiz-results"

type CognitiveLevel = "Remember" | "Understand" | "Apply" | "Analyze" | "Evaluate" | "Create"

interface Question {
  id: number
  question: string
  options: string[]
  correctAnswers: number[]
  type: "single" | "multiple"
  cognitiveLevel?: CognitiveLevel
  explanation?: string
}

interface Quiz {
  fileName: string
  questions: Question[]
}

interface QuizGameProps {
  quiz: Quiz
  fileId: string
  totalTimeMinutes?: number
  difficulty?: "easy" | "moderate" | "hard"
}

const LEVEL_COLORS: Record<CognitiveLevel, string> = {
  Remember: "#7f9fff",
  Understand: "#5dade2",
  Apply: "#58d68d",
  Analyze: "#f8c471",
  Evaluate: "#eb984e",
  Create: "#f1948a",
}

export default function QuizGame({
  quiz,
  fileId,
  totalTimeMinutes = 15,
  difficulty = "moderate",
}: QuizGameProps) {
  const totalTimeSeconds = totalTimeMinutes * 60
  const [game, dispatch] = useReducer(gameReducer, quiz.questions, questions => createGameState(questions, totalTimeSeconds, Date.now()))
  const currentQuestionIndex = game.index
  const currentQuestion = quiz.questions[currentQuestionIndex]
  const selectedAnswers = game.selected
  const timeRemaining = game.remaining
  const totalPoints = game.points
  const currentStreak = game.streak
  const showResults = game.finished
  const record = game.records[currentQuestionIndex]
  const showFeedback = Boolean(record)
  const feedbackIsCorrect = record?.isCorrect === true
  const isLastQuestion = currentQuestionIndex === quiz.questions.length - 1
  const isTimeLow = timeRemaining < 60

  useEffect(() => {
    if (showResults) return
    const timer = setInterval(() => dispatch({type:"tick", now:Date.now()}), 1000)
    return () => clearInterval(timer)
  }, [showResults])

  const handleSelectAnswer = (optionIndex: number) =>
    dispatch({type:"select", index:currentQuestionIndex, option:optionIndex, now:Date.now()})

  const handleNext = () =>
    dispatch({type:"next", index:currentQuestionIndex, review:showFeedback, now:Date.now()})

  const handlePrevious = () =>
    dispatch({type:"previous", index:currentQuestionIndex, now:Date.now()})

  const handleQuit = () => {
    if (confirm("Are you sure you want to quit? Your progress will be lost.")) {
      window.location.href = "/dashboard"
    }
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, "0")}`
  }

  const timeElapsed = totalTimeSeconds - timeRemaining
  const progressPct = ((currentQuestionIndex + 1) / quiz.questions.length) * 100
  const levelColor = currentQuestion.cognitiveLevel
    ? LEVEL_COLORS[currentQuestion.cognitiveLevel]
    : "#7f9fff"

  if (showResults) {
    const {score, cognitiveLevelStats} = summarizeGame(game)
    return (
      <QuizResults
        score={score}
        totalQuestions={quiz.questions.length}
        fileName={quiz.fileName}
        timeElapsed={formatTime(timeElapsed)}
        fileId={fileId}
        difficulty={difficulty}
        points={totalPoints}
        cognitiveLevelStats={cognitiveLevelStats}
      />
    )
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Syne:wght@700;800&display=swap');
        .qg-wrap { font-family: 'DM Sans', 'Segoe UI', sans-serif; }
        .qg-opt { transition: all .18s; cursor: pointer; }
        .qg-opt:hover { border-color: rgba(91,110,232,0.6) !important; background: rgba(91,110,232,0.1) !important; }
        .qg-opt.selected { background: rgba(91,110,232,0.18) !important; border-color: #5B6EE8 !important; }
        .qg-btn { transition: all .2s; cursor: pointer; font-family: 'DM Sans', inherit; }
        .qg-btn:hover:not(:disabled) { transform: translateY(-1px); opacity: 0.9; }
        .qg-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        @keyframes qgPulse {
          0%,100% { box-shadow: 0 0 0 0 rgba(255,107,107,0.3); }
          50% { box-shadow: 0 0 0 6px rgba(255,107,107,0); }
        }
        .timer-low { animation: qgPulse 1s ease-in-out infinite; }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <div
        className="qg-wrap"
        style={{
          width: "100%",
          maxWidth: 640,
          margin: "0 auto",
          padding: "0 16px",
        }}
      >
        {/* Top bar: progress + timer + score */}
        <div
          style={{
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 16,
            padding: "12px 18px",
            marginBottom: 20,
            display: "flex",
            alignItems: "center",
            gap: 16,
          }}
        >
          {/* Question counter */}
          <span
            style={{
              fontFamily: "'Syne', sans-serif",
              fontSize: 15,
              fontWeight: 800,
              color: "#9baeff",
              flexShrink: 0,
            }}
          >
            {currentQuestionIndex + 1}/{quiz.questions.length}
          </span>

          {/* Progress bar */}
          <div
            style={{
              flex: 1,
              height: 6,
              background: "rgba(255,255,255,0.08)",
              borderRadius: 100,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${progressPct}%`,
                height: "100%",
                background: "linear-gradient(90deg,#5B6EE8,#9b7fe8)",
                borderRadius: 100,
                transition: "width .4s ease",
              }}
            />
          </div>

          {/* Timer */}
          <span
            className={isTimeLow ? "timer-low" : ""}
            style={{
              fontFamily: "'Syne', sans-serif",
              fontSize: 15,
              fontWeight: 800,
              color: isTimeLow ? "#FF6B6B" : "#fff",
              flexShrink: 0,
              background: isTimeLow ? "rgba(255,107,107,0.1)" : "rgba(255,255,255,0.05)",
              border: isTimeLow ? "1px solid rgba(255,107,107,0.3)" : "1px solid rgba(255,255,255,0.08)",
              borderRadius: 8,
              padding: "4px 10px",
            }}
          >
            {formatTime(timeRemaining)}
          </span>
        </div>

        {/* Points + streak */}
        <div
          style={{
            display: "flex",
            gap: 10,
            marginBottom: 20,
          }}
        >
          <div
            style={{
              flex: 1,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 12,
              padding: "10px 16px",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M8 1l1.8 3.6L14 5.3l-3 2.9.7 4.1L8 10.4l-3.7 1.9.7-4.1-3-2.9 4.2-.7L8 1z" fill="#FFD43B" />
            </svg>
            <div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.8px" }}>Points</div>
              <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 18, fontWeight: 800, color: "#FFD43B" }}>
                {totalPoints.toLocaleString()}
              </div>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 12,
              padding: "10px 16px",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span style={{ fontSize: 18 }}>🔥</span>
            <div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.8px" }}>Streak</div>
              <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 18, fontWeight: 800, color: "#eb984e" }}>
                {currentStreak}×
              </div>
            </div>
          </div>

          {/* Cognitive level badge */}
          {currentQuestion.cognitiveLevel && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "10px 14px",
                background: `${levelColor}15`,
                border: `1px solid ${levelColor}30`,
                borderRadius: 12,
                gap: 6,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: levelColor,
                }}
              />
              <span style={{ fontSize: 12, fontWeight: 600, color: levelColor }}>
                {currentQuestion.cognitiveLevel}
              </span>
            </div>
          )}
        </div>

        {/* Question card */}
        <div
          style={{
            background: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 20,
            padding: "28px 24px",
            marginBottom: 16,
          }}
        >
          <h2
            style={{
              fontFamily: "'Syne', sans-serif",
              fontSize: "clamp(16px, 2.5vw, 20px)",
              fontWeight: 700,
              color: "#fff",
              margin: "0 0 24px",
              lineHeight: 1.45,
            }}
          >
            {currentQuestion.question}
          </h2>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {currentQuestion.options.map((option, index) => {
              const isSelected = (selectedAnswers[currentQuestion.id] || []).includes(index)
              return (
                <button
                  key={index}
                  className={`qg-opt${isSelected ? " selected" : ""}`}
                  onClick={() => handleSelectAnswer(index)}
                  aria-disabled={showFeedback}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    padding: "14px 18px",
                    borderRadius: 12,
                    border: isSelected
                      ? "1.5px solid #5B6EE8"
                      : "1.5px solid rgba(255,255,255,0.1)",
                    background: isSelected
                      ? "rgba(91,110,232,0.18)"
                      : "rgba(255,255,255,0.03)",
                    color: "#fff",
                    textAlign: "left",
                    fontSize: 14,
                    fontWeight: isSelected ? 600 : 400,
                    width: "100%",
                    fontFamily: "inherit",
                  }}
                >
                  {/* Option letter */}
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      background: isSelected ? "#5B6EE8" : "rgba(255,255,255,0.08)",
                      border: isSelected
                        ? "none"
                        : "1px solid rgba(255,255,255,0.15)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 12,
                      fontWeight: 700,
                      color: isSelected ? "#fff" : "rgba(255,255,255,0.5)",
                      flexShrink: 0,
                    }}
                  >
                    {String.fromCharCode(65 + index)}
                  </div>
                  <span style={{ flex: 1 }}>{option}</span>
                  {isSelected && (
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                      <circle cx="8" cy="8" r="7" fill="#5B6EE8" />
                      <path d="M5 8l2 2 4-4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>
              )
            })}
          </div>

          <p
            style={{
              marginTop: 16,
              fontSize: 11,
              color: "rgba(255,255,255,0.3)",
              textAlign: "center",
            }}
          >
            {currentQuestion.type === "multiple"
              ? "Select all correct answers"
              : "Select the correct answer"}
          </p>

          {/* Feedback display */}
          {showFeedback && (
            <div
              style={{
                marginTop: 20,
                padding: 16,
                borderRadius: 12,
                border: `2px solid ${feedbackIsCorrect ? "#58d68d" : "#FF6B6B"}`,
                background: feedbackIsCorrect ? "rgba(88,214,141,0.1)" : "rgba(255,107,107,0.1)",
                animation: "fadeIn 0.3s ease",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 10,
                }}
              >
                <span style={{ fontSize: 18 }}>
                  {feedbackIsCorrect ? "✅" : "❌"}
                </span>
                <span
                  style={{
                    fontFamily: "'Syne', sans-serif",
                    fontWeight: 700,
                    fontSize: 14,
                    color: feedbackIsCorrect ? "#58d68d" : "#FF6B6B",
                  }}
                >
                  {feedbackIsCorrect ? "Correct!" : "Incorrect"}
                </span>
              </div>

              {!feedbackIsCorrect && (
                <div style={{ marginBottom: 10 }}>
                  <div
                    style={{
                      fontSize: 11,
                      color: "rgba(255,255,255,0.4)",
                      marginBottom: 6,
                      textTransform: "uppercase",
                      fontWeight: 600,
                    }}
                  >
                    Correct Answer:
                  </div>
                  <div
                    style={{
                      padding: 10,
                      background: "rgba(88,214,141,0.15)",
                      borderLeft: "3px solid #58d68d",
                      borderRadius: 6,
                      fontSize: 13,
                      color: "#fff",
                    }}
                  >
                    {currentQuestion.correctAnswers.map((idx) => currentQuestion.options[idx]).join(" / ")}
                  </div>
                </div>
              )}

              <div>
                <div
                  style={{
                    fontSize: 11,
                    color: "rgba(255,255,255,0.4)",
                    marginBottom: 6,
                    textTransform: "uppercase",
                    fontWeight: 600,
                  }}
                >
                  Why:
                </div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", lineHeight: 1.5 }}>
                  {currentQuestion.explanation || "No explanation provided."}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Controls */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <button
            className="qg-btn"
            onClick={handleQuit}
            style={{
              padding: "10px 18px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              color: "rgba(255,107,107,0.7)",
              background: "rgba(255,107,107,0.08)",
              border: "1px solid rgba(255,107,107,0.2)",
            }}
          >
            Quit
          </button>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="qg-btn"
              onClick={handlePrevious}
              disabled={currentQuestionIndex === 0}
              style={{
                padding: "10px 18px",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                color: "rgba(255,255,255,0.5)",
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              ← Previous
            </button>

            <button
              className="qg-btn"
              onClick={handleNext}
              style={{
                padding: "10px 22px",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                color: "#fff",
                background: "linear-gradient(135deg,#5B6EE8,#7b5ea7)",
                border: "none",
                boxShadow: "0 4px 14px rgba(91,110,232,0.35)",
              }}
            >
              {showFeedback ? (isLastQuestion ? "View Results 🏁" : "Continue →") : (isLastQuestion ? "Finish 🏁" : "Next →")}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
