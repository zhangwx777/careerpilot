import { ArrowRight, CalendarDots, CaretRight, ClipboardText, Plus } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../api";
import { MomentActionLink } from "../components/MomentAction";
import { compareDashboardFeed } from "../dashboardFeed";
import { formatDateTime, timeLabel } from "../format";
import type { Dashboard, DashboardFeedItem } from "../types";

function priorityLabel(priority: number | null): string {
  return priority === 1 ? "高" : priority === 2 ? "中" : "低";
}

export function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [removingTaskId, setRemovingTaskId] = useState<number | null>(null);

  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");

  function refresh() {
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    window.addEventListener("preparation-task-updated", refresh);
    window.addEventListener("preparation-plan-updated", refresh);
    return () => {
      window.removeEventListener("preparation-task-updated", refresh);
      window.removeEventListener("preparation-plan-updated", refresh);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    api.dashboard.get()
      .then((result) => { if (!cancelled) setData(result); })
      .catch((reason: Error) => { if (!cancelled) setLoadError(reason.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [revision]);

  const pipeline = data?.pipeline ?? [];
  const feed = data?.feed ?? [];
  const preparationFeed = feed.filter((item) => item.kind === "preparation");
  const timelineFeed = feed.filter((item) => item.kind === "timeline");
  const totalApplications = data?.total_applications ?? pipeline.find((bucket) => bucket.status === "已投递")?.count ?? 0;
  // Older responses include every stage in the applied bucket.
  const stages = data?.stage_counts ?? pipeline.map((bucket) => bucket.status !== "已投递" ? bucket : {
    ...bucket,
    count: Math.max(0, totalApplications - pipeline.reduce((sum, item) => sum + (item.status === "已投递" ? 0 : item.count), 0)),
  });
  const activePipeline = stages.filter((bucket) => bucket.count > 0);
  const maxCount = activePipeline.reduce((max, bucket) => Math.max(max, bucket.count), 0);
  const attentionCount = timelineFeed.filter((item) => item.alert_types.length > 0).length;
  const nextFeed = [...feed].sort(compareDashboardFeed);
  const [primaryRecommendation, ...otherRecommendations] = data?.recommendations ?? [];
  const featuredNodeId = primaryRecommendation?.kind === "timeline" && primaryRecommendation.scheduled_at
    ? primaryRecommendation.id
    : null;
  const agendaItems = nextFeed
    .filter((item) => item.kind === "timeline" && item.scheduled_at && item.id !== featuredNodeId)
    .slice(0, 3);

  function feedLink(item: DashboardFeedItem): string {
    return item.kind === "preparation" && item.task_id
      ? `/practice/${item.task_id}`
      : `/timeline?focus=${item.timeline_node_id ?? item.id}`;
  }

  async function removeTask(taskId: number) {
    setRemovingTaskId(taskId);
    setError("");
    try {
      await api.planner.removeTask(taskId);
      window.dispatchEvent(new Event("preparation-plan-updated"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "移出计划失败");
    } finally {
      setRemovingTaskId(null);
    }
  }

  return (
    <section className="dashboard-page">
      <div className="page-heading dashboard-heading">
        <h1>求职总览</h1>
        <MomentActionLink to="/applications/new"><Plus size={17} weight="bold" aria-hidden="true" />新增投递</MomentActionLink>
      </div>

      {error && <div className="notice error" role="alert">{error}</div>}
      {loading ? (
        <div className="panel loading-state" aria-label="正在读取总览数据">
          <span className="skeleton" /><span className="skeleton" /><span className="skeleton" />
        </div>
      ) : loadError ? (
        <div className="notice error" role="alert">{loadError} <button className="button ghost compact-button" onClick={refresh}>重新读取总览</button></div>
      ) : data && (
        <div className="dashboard-overview-grid">
          <section className="dashboard-focus" aria-labelledby="dashboard-priority">
            <h2 id="dashboard-priority">建议先做</h2>
            {primaryRecommendation ? (
              <div className="dashboard-focus-content">
                <div className="dashboard-focus-main">
                  <h3>{primaryRecommendation.title}</h3>
                  <p>{primaryRecommendation.company_name} · {primaryRecommendation.position_title}</p>
                  <p className="dashboard-focus-reason">{primaryRecommendation.reason.label}</p>
                </div>
                <div className="dashboard-focus-actions">
                  <dl className="dashboard-focus-schedule">
                    <dt><CalendarDots size={15} weight="duotone" aria-hidden="true" />{primaryRecommendation.scheduled_at ? timeLabel(primaryRecommendation.time_mode) : "安排时间"}</dt>
                    <dd>{primaryRecommendation.scheduled_at
                      ? <time dateTime={primaryRecommendation.scheduled_at}>{formatDateTime(primaryRecommendation.scheduled_at)}</time>
                      : "未安排时间"}</dd>
                  </dl>
                  <MomentActionLink className="dashboard-focus-link" to={feedLink(primaryRecommendation)}>
                    {primaryRecommendation.kind === "preparation" ? "进入练习" : "查看节点"} <ArrowRight size={16} aria-hidden="true" />
                  </MomentActionLink>
                </div>
              </div>
            ) : !totalApplications ? (
              <div className="dashboard-focus-main">
                <h3>记录第一条投递</h3>
                <p>填入公司和岗位，或从招聘通知开始。</p>
                <div className="dashboard-focus-actions">
                  <Link className="button primary" to="/applications/new">新增首条投递</Link>
                  <Link className="dashboard-card-link" to="/smart-entry">录入通知 <ArrowRight size={16} aria-hidden="true" /></Link>
                </div>
              </div>
            ) : (
              <div className="dashboard-focus-main">
                <h3>当前没有需要推荐的事项。</h3>
                <p>到备战中心安排练习，或在求职地图查看招聘日程。</p>
              </div>
            )}
            {otherRecommendations.length > 0 && (
              <details className="dashboard-more-recommendations">
                <summary><CaretRight size={14} aria-hidden="true" />其他建议（{otherRecommendations.length}）</summary>
                <ul className="dashboard-recommendations">
                  {otherRecommendations.map((item) => (
                    <li key={item.kind + "-" + item.id}>
                      <Link to={feedLink(item)}>
                        <strong>{item.title}</strong><span>{item.reason.label}</span><CaretRight size={14} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <section className="dashboard-agenda" aria-labelledby="dashboard-agenda-title">
            <div className="dashboard-section-heading">
              <h2 id="dashboard-agenda-title">近期日程</h2>
              <Link className="dashboard-card-link" to="/timeline">查看完整日程 <CaretRight size={14} aria-hidden="true" /></Link>
            </div>
            {agendaItems.length ? (
              <ul className="dashboard-agenda-list">
                {agendaItems.map((item) => {
                  const dateTime = formatDateTime(item.scheduled_at);
                  const [date, , time] = dateTime.split(" ");
                  return (
                    <li key={item.id}>
                      <Link to={feedLink(item)}>
                        <time dateTime={item.scheduled_at ?? undefined} aria-label={timeLabel(item.time_mode) + dateTime}>{date}<small>{timeLabel(item.time_mode)} {time}</small></time>
                        <span><strong>{item.title}</strong><small>{item.company_name}</small></span>
                        <CaretRight size={16} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="dashboard-agenda-empty">{featuredNodeId === null ? "暂无已安排的招聘日程。" : "暂无其他近期日程。"}</p>}
          </section>

          <aside className="dashboard-progress" aria-label="投递和备战进度">
            <section aria-labelledby="dashboard-progress-title">
              <h2 id="dashboard-progress-title">进度概览</h2>
              <dl className="dashboard-metric-grid">
                <div className="dashboard-stat dashboard-stat-total"><dt>全部投递</dt><dd>{totalApplications}<small>条记录</small></dd></div>
                <div className="dashboard-stat"><dt>待练习</dt><dd>{preparationFeed.length}<small>个行动</small></dd></div>
                <div className={"dashboard-stat" + (attentionCount ? " dashboard-stat-attention" : "")}><dt>需关注</dt><dd>{attentionCount}<small>个节点</small></dd></div>
              </dl>
            </section>

            <section className="dashboard-pipeline-card" aria-labelledby="dashboard-pipeline">
              <div className="dashboard-section-heading">
                <h2 id="dashboard-pipeline">投递分布</h2>
                <Link className="dashboard-card-link" to="/applications">查看投递台账 <CaretRight size={14} aria-hidden="true" /></Link>
              </div>
              {activePipeline.length ? (
                <ul className="pipeline-list">
                  {activePipeline.map((bucket) => (
                    <li className="pipeline-row" key={bucket.status}>
                      <span className="pipeline-label">{bucket.status}</span>
                      <span className="pipeline-track" aria-hidden="true"><i style={{ width: (bucket.count / maxCount) * 100 + "%" }} /></span>
                      <span className="pipeline-count">{bucket.count}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="dashboard-pipeline-empty">还没有投递记录</p>}
            </section>
          </aside>

          <section className="dashboard-next-card" aria-labelledby="dashboard-queue">
            <div className="dashboard-section-heading">
              <div><h2 id="dashboard-queue">全部待办</h2><p>{nextFeed.length ? nextFeed.length + " 项待处理事项" : "当前没有待处理事项"}</p></div>
              {totalApplications > 0 && <Link className="dashboard-card-link" to="/planner">管理学习计划 <CaretRight size={14} aria-hidden="true" /></Link>}
            </div>
            {nextFeed.length ? (
              <div className="dashboard-feed-list">
                <div className="dashboard-feed-columns" aria-hidden="true"><span>事项</span><span>安排与状态</span><span>操作</span></div>
                {nextFeed.map((item) => {
                  const isPractice = item.kind === "preparation";
                  return (
                    <article className="dashboard-feed-row" key={item.kind + "-" + item.id}>
                      <div className="dashboard-feed-main">
                        <div className={"dashboard-feed-marker" + (isPractice ? "" : " is-timeline")}>
                          {isPractice ? <ClipboardText size={18} weight="duotone" aria-hidden="true" /> : <CalendarDots size={18} weight="duotone" aria-hidden="true" />}
                        </div>
                        <div>
                          <strong>{item.title}</strong>
                          <span>{item.company_name} · {item.position_title}</span>
                          <small>{isPractice ? item.category : item.node_type ?? "求职节点"}</small>
                        </div>
                      </div>
                      <div className="dashboard-feed-meta">
                        {item.scheduled_at ? <time dateTime={item.scheduled_at}>{timeLabel(item.time_mode)} {formatDateTime(item.scheduled_at)}</time> : <span>未安排时间</span>}
                        <div className="dashboard-feed-status">
                          {isPractice
                            ? <><span>待练习</span><span className={"priority-chip priority-" + (item.priority ?? 3)}>{priorityLabel(item.priority)}</span></>
                            : item.alert_types.map((alert) => <span className={"alert-chip " + (alert === "逾期" || alert === "冲突" ? "alert-逾期" : "alert-临期")} key={alert}>{alert}</span>)}
                        </div>
                      </div>
                      <div className="dashboard-feed-actions">
                        <Link className="dashboard-card-link" to={feedLink(item)}>{isPractice ? "进入练习" : "查看节点"} <CaretRight size={14} aria-hidden="true" /></Link>
                        {isPractice && <button className="button ghost compact-button danger-button" type="button" onClick={() => void removeTask(item.task_id ?? item.id)} disabled={removingTaskId === (item.task_id ?? item.id)}>移出计划</button>}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state dashboard-empty">
                <CalendarDots size={28} weight="duotone" aria-hidden="true" />
                {totalApplications ? <>
                  <span>先在备战中心选择行动，或确认招聘通知以生成求职节点。</span>
                  <Link className="dashboard-card-link" to="/planner">去备战中心 <CaretRight size={14} aria-hidden="true" /></Link>
                </> : <span>确认招聘通知后，笔试和面试安排会出现在这里。</span>}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
