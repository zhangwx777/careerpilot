import { ArrowRight, Bell, Play, Sparkle, Warning } from "@phosphor-icons/react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../api";
import { ContextBar, StatusBadge } from "../components/DesignPrimitives";
import { Pagination } from "../components/Pagination";
import { formatDateTime } from "../format";
import { useRequestScope } from "../hooks/useRequestScope";
import type { BriefingCurrentStates, DailyBriefing, Page } from "../types";

const pageSize = 30;
type CurrentState = BriefingCurrentStates["timeline"][string];

function BriefingItem({ title, to, current, alert, children }: {
  title: string;
  to: string;
  current?: CurrentState;
  alert?: boolean;
  children: ReactNode;
}) {
  const label = current
    ? current.exists ? `当前：${current.status ?? "状态未知"}` : "原记录已删除"
    : "当前状态未读取";
  const heading = <>{alert && <Warning size={15} aria-hidden="true" />}{title}</>;
  return (
    <div className={`briefing-item${alert ? " briefing-item-alert" : ""}`}>
      <div className="briefing-item-head">
        <strong>
          {current?.exists ? (
            <Link to={to}>{heading}<ArrowRight size={14} aria-hidden="true" /></Link>
          ) : heading}
        </strong>
        <StatusBadge tone="neutral">{label}</StatusBadge>
      </div>
      <small>{children}</small>
    </div>
  );
}

export function BriefingPage() {
  const [history, setHistory] = useState<Page<DailyBriefing> | null>(null);
  const [todayBriefing, setTodayBriefing] = useState<DailyBriefing | null>(null);
  const [selected, setSelected] = useState<DailyBriefing | null>(null);
  const [reading, setReading] = useState(true);
  const [action, setAction] = useState<"run" | "analyze" | null>(null);
  const [error, setError] = useState("");
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
  const captureRequest = useRequestScope(today);
  const loading = reading || action !== null;
  const items = history?.items ?? [];
  const dateOptions = selected && !items.some((item) => item.id === selected.id) ? [selected, ...items] : items;

  const loadHistory = useCallback(async (page: number) => {
    const isCurrent = captureRequest();
    setReading(true);
    setError("");
    try {
      const [next, current] = await Promise.all([
        api.briefings.list({ page, page_size: pageSize }),
        page === 1 ? api.briefings.list({ briefing_date: today, page_size: 1 }) : null,
      ]);
      if (!isCurrent()) return;
      const currentBriefing = current?.items[0] ?? null;
      if (page === 1) setTodayBriefing(currentBriefing);
      setHistory(next);
      setSelected(currentBriefing ?? next.items[0] ?? null);
    } catch (reason) {
      if (isCurrent()) setError(reason instanceof Error ? reason.message : "简报读取失败");
    } finally {
      if (isCurrent()) setReading(false);
    }
  }, [captureRequest, today]);

  useEffect(() => {
    setAction(null);
    void loadHistory(1);
  }, [loadHistory]);

  async function showToday() {
    if (todayBriefing) {
      await loadHistory(1);
      return;
    }
    const isCurrent = captureRequest();
    setAction("run");
    setError("");
    try {
      const result = await api.briefings.run();
      if (!isCurrent()) return;
      setTodayBriefing(result);
      setSelected(result);
      await loadHistory(1);
    } catch (reason) {
      if (isCurrent()) setError(reason instanceof Error ? reason.message : "简报生成失败");
    } finally {
      if (isCurrent()) setAction(null);
    }
  }

  async function analyze() {
    if (!selected) return;
    const isCurrent = captureRequest();
    setAction("analyze");
    setError("");
    try {
      const result = await api.briefings.analyze(selected.id);
      if (!isCurrent()) return;
      setSelected(result);
      setTodayBriefing((current) => current?.id === result.id ? result : current);
      setHistory((current) => current && {
        ...current,
        items: current.items.map((item) => item.id === result.id ? result : item),
      });
    } catch (reason) {
      if (isCurrent()) setError(reason instanceof Error ? reason.message : "简报分析失败");
    } finally {
      if (isCurrent()) setAction(null);
    }
  }
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">每日巡检</span>
          <h1>每日简报</h1>
          <p>查看临期安排、当天备战任务与尚未报告的公开面经来源。</p>
        </div>
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}
      <ContextBar className="briefing-toolbar">
        <div className="briefing-toolbar-filter">
          <label>
            查看日期
            <select
              value={selected?.id ?? ""}
              disabled={loading || dateOptions.length === 0}
              onChange={(event) => setSelected(dateOptions.find((item) => item.id === Number(event.target.value)) ?? null)}
            >
              <option value="" disabled>选择日期</option>
              {dateOptions.map((item) => <option key={item.id} value={item.id}>{item.briefing_date}{item.briefing_date === today ? " · 今天" : ""}</option>)}
            </select>
          </label>
          {history && (
            <>
              <span className="briefing-toolbar-count" role="status">已保存 {history.total} 份简报</span>
              <Pagination
                page={history.page}
                pageSize={history.page_size}
                total={history.total}
                onChange={(page) => void loadHistory(page)}
                disabled={loading}
                showTotal={false}
              />
            </>
          )}
        </div>
        <button className="button primary briefing-run-button" type="button" disabled={loading} onClick={() => void showToday()}>
          <Play size={17} aria-hidden="true" />
          {action === "run" ? "正在巡检…" : todayBriefing ? "查看今日简报" : "生成今日简报"}
        </button>
      </ContextBar>
      <div className="briefing-grid">
        <div className="panel briefing-content" aria-busy={loading}>
          {selected ? (
            <>
              <div className="section-title">
                <Bell size={21} />
                <div>
                  <h2>{selected.briefing_date} 简报</h2>
                  <span>生成于 {formatDateTime(selected.created_at)} · 记录生成当时的信息</span>
                </div>
                <StatusBadge tone={selected.payload.analysis_status === "已完成" ? "ready" : selected.payload.analysis_status === "失败" ? "danger" : "neutral"}>{selected.payload.analysis_status ? selected.payload.analysis_status === "失败" ? "AI 分析失败" : `AI 分析${selected.payload.analysis_status}` : "历史简报，无 AI 分析"}</StatusBadge>
              </div>
              {selected.payload.analysis_status === "失败" && (
                <button className="button ghost compact-button" type="button" disabled={loading} onClick={() => void analyze()}>
                  <Sparkle size={15} aria-hidden="true" />{action === "analyze" ? "正在分析…" : "重新分析"}
                </button>
              )}
              {selected.payload.analysis?.summary && <section className="briefing-analysis-summary"><h3>简报判断</h3><p>{selected.payload.analysis.summary}</p></section>}
              <div className="briefing-overview">
                <section>
                  <h3>需要留意</h3>
                  {selected.payload.alerts.length ? selected.payload.alerts.map((item) => (
                    <BriefingItem
                      key={item.timeline_node_id}
                      title={item.title}
                      to={`/timeline?focus=${item.timeline_node_id}`}
                      current={selected.current_states?.timeline?.[item.timeline_node_id]}
                      alert
                    >
                      {item.time_mode === "截止窗口" ? "截止 " : ""}{formatDateTime(item.scheduled_at)} · {item.alert_types.join("、")}
                    </BriefingItem>
                  )) : <p>暂无临期、逾期或冲突安排。</p>}
                </section>
                <section>
                  <h3>当天备战</h3>
                  {selected.payload.today_tasks.length ? selected.payload.today_tasks.map((item) => (
                    <BriefingItem
                      key={item.task_id}
                      title={item.title}
                      to={`/practice/${item.task_id}`}
                      current={selected.current_states?.preparation?.[item.task_id]}
                    >
                      {formatDateTime(item.scheduled_at)}
                    </BriefingItem>
                  )) : <p>当天没有待处理备战任务。</p>}
                </section>
              </div>
              <section>
                <h3>新增公开来源</h3>
                {selected.payload.new_sources.length ? selected.payload.new_sources.map((item) => (
                  <article className="briefing-source-card" key={item.url}><a href={item.url} target="_blank" rel="noreferrer">{item.title}</a><small>{item.company_name && `${item.company_name} · `}{item.position_title}</small>{item.snippet && <p>{item.snippet}</p>}{selected.payload.analysis?.items?.find((analysis) => analysis.url === item.url) && <span className="briefing-source-judgement">{(() => { const judgement = selected.payload.analysis?.items?.find((analysis) => analysis.url === item.url); return judgement ? `${judgement.value === "high" ? "高价值" : judgement.value === "medium" ? "可参考" : "低价值"} · ${judgement.relation === "both" ? "面试与备战相关" : judgement.relation === "interview" ? "与面试相关" : judgement.relation === "preparation" ? "与备战相关" : "暂不相关"}：${judgement.reason}` : ""; })()}</span>}</article>
                )) : <p>没有发现新的来源。</p>}
              </section>
              {selected.payload.search_errors.length > 0 && (
                <section>
                  <h3>搜索未完成</h3>
                  {selected.payload.search_errors.map((item) => (
                    <p key={item.application_id}>投递 #{item.application_id}：{item.message}</p>
                  ))}
                </section>
              )}
            </>
          ) : loading ? (
            <div className="loading-state" aria-label="正在读取简报">
              <span className="skeleton" /><span className="skeleton" /><span className="skeleton" />
            </div>
          ) : history ? (
            <div className="empty-state">
              <Bell size={36} weight="duotone" aria-hidden="true" />
              <strong>还没有每日简报</strong>
              <span>点击“生成今日简报”开始今天的本地巡检。</span>
            </div>
          ) : (
            <div className="empty-state">
              <button className="button ghost" type="button" onClick={() => void loadHistory(1)}>重新读取简报</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
