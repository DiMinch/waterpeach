"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Play, RotateCcw, Code2, SplitSquareHorizontal, ShieldCheck, RefreshCw } from "lucide-react";
import { Workspace } from "@/app/(workspace)/workspace";
import { request } from "@/lib/api-client";
import type {
  DemoResetResponse,
  DemoScenarioResponse,
  RiskEvaluateResponse,
  WebhookDeliveryListResponse,
  WebhookDeliveryOut,
} from "@/types/api";

export default function DemoSplitViewPage() {
  const [viewMode, setViewMode] = useState<"split" | "b2b">("split");
  const [scenarioInfo, setScenarioInfo] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const [apiKey, setApiKey] = useState("wp_dev_b2b_api_key");
  const [partnerRef, setPartnerRef] = useState("PARTNER-SDK-2026-001");
  const [senderId, setSenderId] = useState("usr_minh_01");
  const [recipientName, setRecipientName] = useState("NGUYEN VAN A");
  const [recipientAccount, setRecipientAccount] = useState("190388889999");
  const [recipientBank, setRecipientBank] = useState("Techcombank");
  const [amount, setAmount] = useState("25000000");
  const [transferNote, setTransferNote] = useState(
    "Nop tien tam giu xac minh ho so",
  );
  const [webhookUrl, setWebhookUrl] = useState("");
  const [inActiveCall, setInActiveCall] = useState(true);
  const [b2bResult, setB2bResult] = useState<RiskEvaluateResponse | null>(null);
  const [b2bError, setB2bError] = useState("");
  const [deliveries, setDeliveries] = useState<WebhookDeliveryOut[]>([]);
  const [deliveriesBusy, setDeliveriesBusy] = useState(false);

  const loadWebhookDeliveries = useCallback(async () => {
    setDeliveriesBusy(true);
    try {
      const res = await request<WebhookDeliveryListResponse>(
        "/risk/webhooks/deliveries?limit=10",
        {
          skipAuth: true,
          headers: { "X-API-Key": apiKey.trim() },
        },
      );
      setDeliveries(res.deliveries);
    } catch {
      // Keep existing deliveries list if B2B key is invalid or API offline.
    } finally {
      setDeliveriesBusy(false);
    }
  }, [apiKey]);

  async function retryWebhook(deliveryId: string) {
    setDeliveriesBusy(true);
    try {
      await request<WebhookDeliveryOut>(
        `/risk/webhooks/deliveries/${encodeURIComponent(deliveryId)}/retry`,
        {
          method: "POST",
          skipAuth: true,
          headers: { "X-API-Key": apiKey.trim() },
        },
      );
      await loadWebhookDeliveries();
    } catch (error) {
      setB2bError(
        error instanceof Error ? error.message : "Không thể gửi lại webhook.",
      );
    } finally {
      setDeliveriesBusy(false);
    }
  }

  async function triggerScenario(id: 1 | 2 | 3) {
    setBusy(true);
    try {
      const res = await request<DemoScenarioResponse>(`/demo/scenario/${id}`, {
        method: "POST",
      });
      setScenarioInfo(`Kịch bản ${res.scenario_id}: ${res.title} — ${res.next_step}`);
    } catch (error) {
      setScenarioInfo(
        error instanceof Error
          ? `Không thể chạy kịch bản: ${error.message}`
          : "Không thể chạy kịch bản.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function resetDemoData() {
    setBusy(true);
    try {
      const res = await request<DemoResetResponse>("/demo/reset", {
        method: "POST",
      });
      setScenarioInfo(
        `Đã khôi phục dữ liệu sạch (${res.users} tài khoản, ${res.transactions} giao dịch).`,
      );
    } catch (error) {
      setScenarioInfo(
        error instanceof Error
          ? `Không thể đặt lại dữ liệu: ${error.message}`
          : "Không thể đặt lại dữ liệu.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function runB2bEvaluate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setB2bError("");
    setBusy(true);
    try {
      const res = await request<RiskEvaluateResponse>("/risk/evaluate", {
        method: "POST",
        skipAuth: true,
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": apiKey.trim(),
        },
        body: JSON.stringify({
          partner_tx_ref: partnerRef.trim(),
          sender_id: senderId.trim(),
          recipient_name: recipientName.trim(),
          recipient_account: recipientAccount.trim(),
          recipient_bank: recipientBank.trim(),
          amount: Number(amount.replace(/\D/g, "")) || 1000000,
          transfer_note: transferNote,
          in_active_call: inActiveCall,
          is_copy_pasted_account: true,
          ...(webhookUrl.trim() ? { webhook_url: webhookUrl.trim() } : {}),
        }),
      });
      setB2bResult(res);
      void loadWebhookDeliveries();
    } catch (error) {
      setB2bResult(null);
      setB2bError(
        error instanceof Error
          ? error.message
          : "Không thể gọi B2B Risk API.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="demo-control-shell">
      <div className="demo-control-bar">
        <div className="demo-control-brand">
          <ShieldCheck size={18} />
          <b>waterpeach · Live Demo &amp; B2B SDK</b>
          <nav className="demo-role-links">
            <Link href="/victim">Bác Minh</Link>
            <Link href="/guardian">Anh Nam</Link>
            <Link href="/fraud-ops">Chị Linh (Fraud Ops)</Link>
            <Link href="/login">Đăng nhập</Link>
          </nav>
        </div>
        <div className="demo-control-actions">
          <button
            type="button"
            className={viewMode === "split" ? "active" : ""}
            onClick={() => setViewMode("split")}
          >
            <SplitSquareHorizontal size={15} /> Split-View (2 máy)
          </button>
          <button
            type="button"
            className={viewMode === "b2b" ? "active" : ""}
            onClick={() => {
              setViewMode("b2b");
              void loadWebhookDeliveries();
            }}
          >
            <Code2 size={15} /> B2B SDK Playground
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerScenario(1)}
          >
            <Play size={14} /> KB1: Giả danh Công an
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerScenario(2)}
          >
            <Play size={14} /> KB2: Hợp lệ (Giảm FP)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerScenario(3)}
          >
            <Play size={14} /> KB3: Quét tin nhắn
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void resetDemoData()}
          >
            <RotateCcw size={14} /> Reset Demo
          </button>
        </div>
      </div>

      {scenarioInfo && (
        <div className="demo-scenario-banner" role="status">
          {scenarioInfo}
        </div>
      )}

      {viewMode === "split" ? (
        <div className="split-layout">
          <div className="split-pane">
            <div className="split-label">
              <span className="live-dot" />
              <b>Bác Minh (Người được bảo vệ)</b>
              <small>Mobile Banking SDK</small>
            </div>
            <Workspace key="split-victim" role="victim" demoAutoAuth />
          </div>
          <div className="split-pane">
            <div className="split-label">
              <span className="live-dot" />
              <b>Anh Nam (Người giám hộ)</b>
              <small>Family Guardian Hub · Real-time</small>
            </div>
            <Workspace key="split-guardian" role="guardian" demoAutoAuth />
          </div>
        </div>
      ) : (
        <section className="b2b-playground">
          <div className="b2b-card">
            <h2>B2B Partner Risk API (`POST /api/v1/risk/evaluate`)</h2>
            <p>
              Mô phỏng Core Banking / Ví điện tử gửi payload giao dịch kèm header{" "}
              <code>X-API-Key</code> để chấm điểm rủi ro trước khi giải ngân.
            </p>
            <form className="b2b-form" onSubmit={runB2bEvaluate}>
              <label>
                X-API-Key
                <input
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  required
                />
              </label>
              <label>
                Partner Tx Ref
                <input
                  value={partnerRef}
                  onChange={(e) => setPartnerRef(e.target.value)}
                  required
                />
              </label>
              <label>
                Sender ID
                <input
                  value={senderId}
                  onChange={(e) => setSenderId(e.target.value)}
                  required
                />
              </label>
              <label>
                Tên người nhận
                <input
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  required
                />
              </label>
              <label>
                STK nhận
                <input
                  value={recipientAccount}
                  onChange={(e) => setRecipientAccount(e.target.value)}
                  required
                />
              </label>
              <label>
                Ngân hàng
                <input
                  value={recipientBank}
                  onChange={(e) => setRecipientBank(e.target.value)}
                />
              </label>
              <label>
                Số tiền (VNĐ)
                <input
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </label>
              <label>
                Nội dung chuyển khoản
                <input
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                />
              </label>
              <label>
                Webhook Callback URL (tùy chọn)
                <input
                  type="url"
                  placeholder="https://partner-bank.example/webhooks/waterpeach"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                />
              </label>
              <label className="remember-option">
                <input
                  type="checkbox"
                  checked={inActiveCall}
                  onChange={(e) => setInActiveCall(e.target.checked)}
                />{" "}
                Telemetry: `in_active_call = true`
              </label>
              <button className="primary-btn" type="submit" disabled={busy}>
                {busy ? "Đang chấm điểm…" : "Gửi POST /api/v1/risk/evaluate"}
              </button>
            </form>
            {b2bError && <div className="login-error">{b2bError}</div>}
          </div>
          <div className="b2b-card">
            <h3>Response Payload (JSON)</h3>
            <pre className="b2b-json">
              {b2bResult
                ? JSON.stringify(b2bResult, null, 2)
                : "// Nhấn nút gửi để xem kết quả AI Risk Engine & Social Circuit Breaker."}
            </pre>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "1rem" }}>
              <h3 style={{ margin: 0 }}>B2B Webhook Delivery Log</h3>
              <button
                type="button"
                className="secondary-btn"
                disabled={deliveriesBusy}
                onClick={() => void loadWebhookDeliveries()}
              >
                <RefreshCw size={14} /> Làm mới
              </button>
            </div>
            {deliveries.length === 0 ? (
              <p style={{ fontSize: "0.875rem", opacity: 0.75, marginTop: "0.5rem" }}>
                Chưa có webhook callback nào. Nhập Webhook URL ở trên rồi quyết định giao dịch để xem nhật ký ký HMAC-SHA256.
              </p>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, marginTop: "0.5rem", display: "grid", gap: "0.5rem" }}>
                {deliveries.map((d) => (
                  <li
                    key={d.delivery_id}
                    style={{
                      border: "1px solid rgba(0,0,0,0.1)",
                      borderRadius: "8px",
                      padding: "0.65rem",
                      fontSize: "0.82rem",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                      <strong>
                        {d.event} · {d.status.toUpperCase()} ({d.attempts} lần)
                      </strong>
                      {d.status !== "delivered" && (
                        <button
                          type="button"
                          disabled={deliveriesBusy}
                          onClick={() => void retryWebhook(d.delivery_id)}
                        >
                          Gửi lại
                        </button>
                      )}
                    </div>
                    <div>
                      TX: <code>{d.tx_id}</code> → <code>{d.target_url}</code>
                    </div>
                    <div style={{ opacity: 0.75 }}>
                      Signature: <code>{d.signature.slice(0, 24)}…</code>
                      {d.http_status ? ` · HTTP ${d.http_status}` : ""}
                      {d.last_error ? ` · ${d.last_error}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
