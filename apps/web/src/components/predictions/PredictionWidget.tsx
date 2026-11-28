"use client";

import React, { useState, useEffect, useCallback } from "react";
import { api } from "../../lib/api";
import type { PredictionDto, PredictionOption } from "@repo/common";

interface PredictionWidgetProps {
  streamId: string;
  token: string | null;
  user: any;
  isCreator?: boolean;
  prediction?: PredictionDto | null;
  onPredictionUpdate?: (pred: PredictionDto | null) => void;
}

export function PredictionWidget({
  streamId,
  token,
  user,
  isCreator = false,
  prediction: propPrediction,
  onPredictionUpdate,
}: PredictionWidgetProps) {
  const [prediction, setPrediction] = useState<PredictionDto | null>(propPrediction || null);
  const [userPoints, setUserPoints] = useState<number | null>(null);
  const [selectedOption, setSelectedOption] = useState<PredictionOption>("YES");
  const [stakeAmount, setStakeAmount] = useState<number>(100);
  const [loading, setLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Creator state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newQuestion, setNewQuestion] = useState("");

  // Sync prop prediction
  useEffect(() => {
    if (propPrediction !== undefined) {
      setPrediction(propPrediction);
    }
  }, [propPrediction]);

  // Fetch virtual points balance
  const fetchPoints = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api.predictions.getBalance(token);
      if (res.success && res.data) {
        setUserPoints(res.data.virtualPoints);
      }
    } catch {
      // ignore
    }
  }, [token]);

  // Fetch active prediction if not provided
  const fetchActivePrediction = useCallback(async () => {
    if (!streamId) return;
    try {
      const res = await api.predictions.getActive(streamId, token || undefined);
      if (res.success) {
        setPrediction(res.data);
        if (onPredictionUpdate) onPredictionUpdate(res.data);
      }
    } catch {
      // ignore
    }
  }, [streamId, token, onPredictionUpdate]);

  useEffect(() => {
    fetchPoints();
    fetchActivePrediction();
  }, [fetchPoints, fetchActivePrediction]);

  // Handle entering prediction
  const handleEnterPrediction = async () => {
    if (!token) {
      setActionError("Please log in to participate in predictions");
      return;
    }
    if (!prediction || prediction.status !== "OPEN") {
      setActionError("Prediction is not open for entries");
      return;
    }
    if (stakeAmount <= 0) {
      setActionError("Stake amount must be greater than 0");
      return;
    }
    if (userPoints !== null && stakeAmount > userPoints) {
      setActionError(`Insufficient points. You have ${userPoints.toLocaleString()} pts`);
      return;
    }

    setLoading(true);
    setActionError(null);
    setActionSuccess(null);

    const res = await api.predictions.enter(
      prediction.id,
      { option: selectedOption, stake: stakeAmount },
      token
    );

    setLoading(false);
    if (res.success && res.data) {
      setActionSuccess(`Successfully staked ${stakeAmount} pts on ${selectedOption}!`);
      setPrediction(res.data.prediction);
      setUserPoints(res.data.balance);
      if (onPredictionUpdate) onPredictionUpdate(res.data.prediction);
    } else {
      setActionError(res.error || "Failed to enter prediction");
    }
  };

  // Creator: Create prediction
  const handleCreatePrediction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;

    setLoading(true);
    setActionError(null);
    setActionSuccess(null);

    const res = await api.predictions.create(streamId, newQuestion.trim(), token || undefined);
    setLoading(false);

    if (res.success && res.data) {
      setPrediction(res.data);
      setShowCreateForm(false);
      setNewQuestion("");
      setActionSuccess("Prediction launched successfully!");
      if (onPredictionUpdate) onPredictionUpdate(res.data);
    } else {
      setActionError(res.error || "Failed to create prediction");
    }
  };

  // Creator: Lock prediction
  const handleLock = async () => {
    if (!prediction) return;
    setLoading(true);
    setActionError(null);

    const res = await api.predictions.lock(prediction.id, token || undefined);
    setLoading(false);

    if (res.success && res.data) {
      setPrediction(res.data);
      setActionSuccess("Prediction locked! No more entries allowed.");
      if (onPredictionUpdate) onPredictionUpdate(res.data);
    } else {
      setActionError(res.error || "Failed to lock prediction");
    }
  };

  // Creator: Resolve prediction
  const handleResolve = async (winningOption: PredictionOption) => {
    if (!prediction) return;
    if (!confirm(`Confirm resolving prediction with ${winningOption} as the winner? Winners receive 2× payout.`)) {
      return;
    }

    setLoading(true);
    setActionError(null);

    const res = await api.predictions.resolve(prediction.id, winningOption, token || undefined);
    setLoading(false);

    if (res.success && res.data) {
      setPrediction(res.data.prediction);
      setActionSuccess(`Prediction resolved! ${winningOption} won. 2× payouts distributed.`);
      fetchPoints();
      if (onPredictionUpdate) onPredictionUpdate(res.data.prediction);
    } else {
      setActionError(res.error || "Failed to resolve prediction");
    }
  };

  // Calculation for ratios
  const totalYes = prediction?.totalYesPoints || 0;
  const totalNo = prediction?.totalNoPoints || 0;
  const totalStake = totalYes + totalNo;
  const yesPercent = totalStake > 0 ? Math.round((totalYes / totalStake) * 100) : 50;
  const noPercent = totalStake > 0 ? 100 - yesPercent : 50;

  return (
    <div style={{
      background: "#121216",
      border: "1px solid rgba(var(--fg-rgb), 0.08)",
      borderRadius: "var(--radius-md)",
      padding: "16px",
      boxShadow: "none",
      color: "var(--label)",
      fontSize: "13px",
      display: "flex",
      flexDirection: "column",
      gap: "12px",
    }}>
      {/* Header bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid rgba(var(--fg-rgb), 0.06)", paddingBottom: "10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "16px" }}>🎯</span>
          <span style={{ fontWeight: 700, letterSpacing: "0.5px", fontSize: "13px", color: "var(--label)" }}>
            VIRTUAL PREDICTIONS
          </span>
          {prediction && (
            <span style={{
              fontSize: "10px",
              fontWeight: 700,
              padding: "2px 8px",
              borderRadius: "var(--radius-md)",
              letterSpacing: "0.5px",
              background:
                prediction.status === "OPEN"
                  ? "color-mix(in srgb, var(--system-green) 15%, transparent)"
                  : prediction.status === "LOCKED"
                  ? "color-mix(in srgb, var(--system-orange) 15%, transparent)"
                  : prediction.status === "RESOLVED"
                  ? "color-mix(in srgb, var(--tint) 15%, transparent)"
                  : "rgba(148, 163, 184, 0.15)",
              color:
                prediction.status === "OPEN"
                  ? "#4ade80"
                  : prediction.status === "LOCKED"
                  ? "#fbbf24"
                  : prediction.status === "RESOLVED"
                  ? "var(--tint-text)"
                  : "#94a3b8",
              border: `1px solid ${
                prediction.status === "OPEN"
                  ? "color-mix(in srgb, var(--system-green) 30%, transparent)"
                  : prediction.status === "LOCKED"
                  ? "color-mix(in srgb, var(--system-orange) 30%, transparent)"
                  : prediction.status === "RESOLVED"
                  ? "color-mix(in srgb, var(--tint) 30%, transparent)"
                  : "rgba(148, 163, 184, 0.3)"
              }`,
            }}>
              {prediction.status}
            </span>
          )}
        </div>

        {/* User virtual balance */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span style={{
            background: "color-mix(in srgb, var(--system-orange) 12%, transparent)",
            border: "1px solid color-mix(in srgb, var(--system-orange) 30%, transparent)",
            color: "#fde047",
            padding: "3px 8px",
            borderRadius: "var(--radius-sm)",
            fontSize: "11px",
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
          }}>
            💰 {userPoints !== null ? userPoints.toLocaleString() : "..."} pts
          </span>
          <button
            onClick={fetchPoints}
            title="Refresh points balance"
            style={{
              background: "transparent",
              border: "none",
              color: "var(--label-secondary)",
              cursor: "pointer",
              padding: "2px 4px",
              fontSize: "12px",
            }}
          >
            ↻
          </button>
        </div>
      </div>

      {/* Alerts */}
      {actionError && (
        <div style={{
          background: "color-mix(in srgb, var(--system-red) 12%, transparent)",
          border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
          color: "#fca5a5",
          padding: "8px 12px",
          borderRadius: "var(--radius-sm)",
          fontSize: "12px",
        }}>
          ⚠️ {actionError}
        </div>
      )}
      {actionSuccess && (
        <div style={{
          background: "color-mix(in srgb, var(--system-green) 12%, transparent)",
          border: "1px solid color-mix(in srgb, var(--system-green) 30%, transparent)",
          color: "#86efac",
          padding: "8px 12px",
          borderRadius: "var(--radius-sm)",
          fontSize: "12px",
        }}>
          ✓ {actionSuccess}
        </div>
      )}

      {/* Case 1: No active prediction */}
      {!prediction ? (
        <div style={{ textAlign: "center", padding: "16px 8px", color: "var(--label-secondary)" }}>
          <div style={{ fontSize: "28px", marginBottom: "8px" }}>🎲</div>
          <p style={{ margin: "0 0 10px 0", fontSize: "13px" }}>No active prediction right now.</p>
          {isCreator ? (
            <div>
              {!showCreateForm ? (
                <button
                  onClick={() => setShowCreateForm(true)}
                  style={{
                    background: "var(--tint)",
                    border: "none",
                    color: "#fff",
                    fontWeight: 600,
                    padding: "7px 16px",
                    borderRadius: "var(--radius-sm)",
                    cursor: "pointer",
                    fontSize: "12px",
                    boxShadow: "none",
                  }}
                >
                  + Create Prediction
                </button>
              ) : (
                <form onSubmit={handleCreatePrediction} style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "10px", textAlign: "left" }}>
                  <label style={{ fontSize: "11px", fontWeight: 600, color: "var(--label-secondary)" }}>
                    Prediction Question:
                  </label>
                  <input
                    type="text"
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder="e.g. Will we win this match? (YES / NO)"
                    required
                    maxLength={200}
                    style={{
                      background: "var(--surface)",
                      border: "1px solid rgba(var(--fg-rgb), 0.12)",
                      borderRadius: "var(--radius-sm)",
                      padding: "8px 10px",
                      color: "var(--label)",
                      fontSize: "12px",
                      outline: "none",
                    }}
                  />
                  <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(false)}
                      style={{
                        background: "rgba(var(--fg-rgb), 0.06)",
                        border: "1px solid rgba(var(--fg-rgb), 0.1)",
                        color: "var(--label-secondary)",
                        padding: "6px 12px",
                        borderRadius: "var(--radius-sm)",
                        cursor: "pointer",
                        fontSize: "12px",
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={loading || !newQuestion.trim()}
                      style={{
                        background: "linear-gradient(135deg, #10b981, #059669)",
                        border: "none",
                        color: "#fff",
                        fontWeight: 600,
                        padding: "6px 14px",
                        borderRadius: "var(--radius-sm)",
                        cursor: "pointer",
                        fontSize: "12px",
                      }}
                    >
                      {loading ? "Starting..." : "Start Prediction"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <span style={{ fontSize: "11px", color: "var(--label-tertiary)" }}>
              Predictions appear when the streamer starts a challenge!
            </span>
          )}
        </div>
      ) : (
        /* Case 2: Active or Resolved Prediction */
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {/* Question title */}
          <div style={{ fontWeight: 700, fontSize: "14px", color: "#f8fafc", lineHeight: 1.4 }}>
            {prediction.question}
          </div>

          {/* Ratio bar */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", marginBottom: "4px" }}>
              <span style={{ color: "#38bdf8", fontWeight: 700 }}>
                YES {yesPercent}% ({totalYes.toLocaleString()} pts)
              </span>
              <span style={{ color: "#f87171", fontWeight: 700 }}>
                NO {noPercent}% ({totalNo.toLocaleString()} pts)
              </span>
            </div>
            <div style={{
              height: "8px",
              borderRadius: "var(--radius-xs)",
              background: "rgba(248, 113, 113, 0.4)",
              overflow: "hidden",
              display: "flex",
            }}>
              <div style={{
                width: `${yesPercent}%`,
                background: "linear-gradient(90deg, #0284c7, #38bdf8)",
                transition: "width 0.4s ease",
              }} />
              <div style={{
                width: `${noPercent}%`,
                background: "linear-gradient(90deg, #f87171, var(--system-red))",
                transition: "width 0.4s ease",
              }} />
            </div>
          </div>

          {/* User's entry status if already staked */}
          {prediction.userEntry && (
            <div style={{
              background: "rgba(var(--fg-rgb), 0.03)",
              border: "1px dashed rgba(var(--fg-rgb), 0.12)",
              borderRadius: "var(--radius-sm)",
              padding: "8px 12px",
              fontSize: "12px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}>
              <div>
                <span style={{ color: "var(--label-secondary)" }}>Your Pick: </span>
                <strong style={{
                  color: prediction.userEntry.option === "YES" ? "#38bdf8" : "#f87171",
                  fontWeight: 700,
                }}>
                  {prediction.userEntry.option}
                </strong>{" "}
                <span style={{ color: "var(--label-secondary)" }}>
                  ({prediction.userEntry.stake.toLocaleString()} pts)
                </span>
              </div>
              <div>
                {prediction.status === "RESOLVED" ? (
                  prediction.winningOption === prediction.userEntry.option ? (
                    <span style={{ color: "#4ade80", fontWeight: 700 }}>
                      🎉 Won {(prediction.userEntry.payout ?? prediction.userEntry.stake * 2).toLocaleString()} pts!
                    </span>
                  ) : (
                    <span style={{ color: "#f87171", fontWeight: 600 }}>0 pts (Lost)</span>
                  )
                ) : (
                  <span style={{ color: "#a78bfa", fontSize: "11px" }}>
                    Potential win: {(prediction.userEntry.stake * 2).toLocaleString()} pts (2×)
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Entry Form: Only if OPEN and user hasn't staked yet */}
          {prediction.status === "OPEN" && !prediction.userEntry && (
            <div style={{
              background: "var(--surface)",
              border: "1px solid rgba(var(--fg-rgb), 0.06)",
              borderRadius: "var(--radius-md)",
              padding: "10px",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}>
              {/* Option toggle buttons */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setSelectedOption("YES")}
                  style={{
                    padding: "8px",
                    borderRadius: "var(--radius-sm)",
                    fontWeight: 700,
                    fontSize: "13px",
                    cursor: "pointer",
                    border: selectedOption === "YES"
                      ? "2px solid #38bdf8"
                      : "1px solid rgba(var(--fg-rgb), 0.1)",
                    background: selectedOption === "YES"
                      ? "rgba(56, 189, 248, 0.2)"
                      : "rgba(var(--fg-rgb), 0.03)",
                    color: selectedOption === "YES" ? "#38bdf8" : "#94a3b8",
                    transition: "all 0.15s ease",
                  }}
                >
                  YES
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOption("NO")}
                  style={{
                    padding: "8px",
                    borderRadius: "var(--radius-sm)",
                    fontWeight: 700,
                    fontSize: "13px",
                    cursor: "pointer",
                    border: selectedOption === "NO"
                      ? "2px solid #f87171"
                      : "1px solid rgba(var(--fg-rgb), 0.1)",
                    background: selectedOption === "NO"
                      ? "rgba(248, 113, 113, 0.2)"
                      : "rgba(var(--fg-rgb), 0.03)",
                    color: selectedOption === "NO" ? "#f87171" : "#94a3b8",
                    transition: "all 0.15s ease",
                  }}
                >
                  NO
                </button>
              </div>

              {/* Stake input & preset chips */}
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <input
                  type="number"
                  min={1}
                  max={userPoints ?? 100000}
                  value={stakeAmount}
                  onChange={(e) => setStakeAmount(Math.max(1, parseInt(e.target.value) || 0))}
                  style={{
                    flex: 1,
                    background: "rgba(0,0,0,0.4)",
                    border: "1px solid rgba(var(--fg-rgb), 0.12)",
                    borderRadius: "var(--radius-sm)",
                    padding: "6px 8px",
                    color: "#fff",
                    fontSize: "12px",
                    outline: "none",
                  }}
                />
                {[50, 100, 250, 500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setStakeAmount(amt)}
                    style={{
                      background: "rgba(var(--fg-rgb), 0.06)",
                      border: "1px solid rgba(var(--fg-rgb), 0.08)",
                      borderRadius: "var(--radius-sm)",
                      color: "var(--label-secondary)",
                      fontSize: "11px",
                      padding: "5px 6px",
                      cursor: "pointer",
                    }}
                  >
                    {amt}
                  </button>
                ))}
                {userPoints !== null && (
                  <button
                    type="button"
                    onClick={() => setStakeAmount(userPoints)}
                    style={{
                      background: "color-mix(in srgb, var(--system-orange) 15%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--system-orange) 30%, transparent)",
                      borderRadius: "var(--radius-sm)",
                      color: "#fde047",
                      fontSize: "11px",
                      fontWeight: 700,
                      padding: "5px 6px",
                      cursor: "pointer",
                    }}
                  >
                    MAX
                  </button>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="button"
                onClick={handleEnterPrediction}
                disabled={loading || (userPoints !== null && userPoints < stakeAmount)}
                style={{
                  background: selectedOption === "YES"
                    ? "linear-gradient(135deg, #0284c7, #0369a1)"
                    : "linear-gradient(135deg, #dc2626, #b91c1c)",
                  border: "none",
                  borderRadius: "var(--radius-sm)",
                  padding: "8px",
                  color: "var(--label)",
                  fontWeight: 700,
                  fontSize: "13px",
                  cursor: "pointer",
                  marginTop: "4px",
                }}
              >
                {loading ? "Placing Stake..." : `Stake ${stakeAmount} pts on ${selectedOption} (2× Payout)`}
              </button>

              <div style={{ textAlign: "center", fontSize: "10px", color: "var(--label-tertiary)" }}>
                🔒 Virtual SpawniX points only • No real money
              </div>
            </div>
          )}

          {/* Outcome resolution banner */}
          {prediction.status === "RESOLVED" && (
            <div style={{
              background: "color-mix(in srgb, var(--tint) 12%, transparent)",
              border: "1px solid color-mix(in srgb, var(--tint) 30%, transparent)",
              borderRadius: "var(--radius-sm)",
              padding: "10px",
              textAlign: "center",
            }}>
              <span style={{ fontSize: "18px" }}>🏆</span>
              <div style={{ fontWeight: 700, color: "var(--tint-text)", fontSize: "14px" }}>
                Winner: {prediction.winningOption}
              </div>
              <div style={{ fontSize: "11px", color: "var(--tint-text)", marginTop: "2px" }}>
                2× payout distributed to all {prediction.winningOption} voters!
              </div>
            </div>
          )}

          {/* Creator controls */}
          {isCreator && (
            <div style={{
              marginTop: "4px",
              paddingTop: "8px",
              borderTop: "1px solid rgba(var(--fg-rgb), 0.08)",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}>
              <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--label-secondary)" }}>
                CREATOR CONTROLS:
              </span>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {prediction.status === "OPEN" && (
                  <button
                    onClick={handleLock}
                    disabled={loading}
                    style={{
                      background: "color-mix(in srgb, var(--system-orange) 15%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--system-orange) 40%, transparent)",
                      color: "#fbbf24",
                      padding: "6px 12px",
                      borderRadius: "var(--radius-sm)",
                      fontSize: "11px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    🔒 Lock Entries
                  </button>
                )}

                {(prediction.status === "OPEN" || prediction.status === "LOCKED") && (
                  <>
                    <button
                      onClick={() => handleResolve("YES")}
                      disabled={loading}
                      style={{
                        background: "rgba(56, 189, 248, 0.15)",
                        border: "1px solid rgba(56, 189, 248, 0.4)",
                        color: "#38bdf8",
                        padding: "6px 12px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "11px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      🏆 Resolve: YES Won
                    </button>
                    <button
                      onClick={() => handleResolve("NO")}
                      disabled={loading}
                      style={{
                        background: "rgba(248, 113, 113, 0.15)",
                        border: "1px solid rgba(248, 113, 113, 0.4)",
                        color: "#f87171",
                        padding: "6px 12px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "11px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      🏆 Resolve: NO Won
                    </button>
                  </>
                )}

                {prediction.status === "RESOLVED" && (
                  <button
                    onClick={() => {
                      setPrediction(null);
                      setShowCreateForm(true);
                    }}
                    style={{
                      background: "var(--tint)",
                      border: "none",
                      color: "#fff",
                      padding: "6px 12px",
                      borderRadius: "var(--radius-sm)",
                      fontSize: "11px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    + Start New Prediction
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
