"""Public engineering references and fictional job-search records for the local demo."""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import DateTime
from sqlalchemy.orm import Session
from sqlalchemy.types import TypeDecorator

from app.briefing_ai import BriefingAnalysis, BriefingAnalysisItem
from app.intel_schemas import Fact, IntelInsight, IntelPayload, IntelQuestion, InterviewRound, SourceRecord
from app.llm.config_store import save_provider, save_role_providers, set_default_provider
from app.models import (
    Application, Company, DailyBriefing, IntelChatMessage, InterviewIntel,
    ParseSession, PlannerSession, Position, PreparationTask, ReportedSource,
    ResumeProfile, TimelineNode,
)
from app.parsing import NoticeExtraction, SHANGHAI_TZ
from app.planner_schemas import PlannerAction, PlannerDraft, PlannerEvidence, PreparationAnswer, PreparationFeedback


DEMO_PROVIDER = "openai-responses"
DEMO_MODELS = {"openai-responses": "gpt-5.4-mini", "openai-chat": "deepseek-flash"}


class DemoUtcDateTime(TypeDecorator):
    """Keep SQLite timestamps in UTC and restore their offset for API reads."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value, _dialect):
        if value is not None and value.tzinfo is not None:
            return value.astimezone(timezone.utc).replace(tzinfo=None)
        return value

    def process_result_value(self, value, _dialect):
        return value.replace(tzinfo=timezone.utc) if value is not None else None


@dataclass(frozen=True)
class Case:
    company: str
    industry: str
    city: str
    position: str
    status: str
    applied_days_ago: int
    progress: str
    focus: str
    source_title: str
    source_url: str
    source_summary: str
    round_type: str
    question: str
    outline: str


CASES = (
    Case(
        company="美团", industry="本地生活", city="北京",
        position="后端开发工程师（即时配送）", status="二面", applied_days_ago=10,
        progress="一面已完成。二面前整理校园配送项目里预计送达时间偏差的排查过程。",
        focus="即时配送的订单状态、配送时效预估与异常监控。",
        source_title="机器学习在美团配送系统的实践",
        source_url="https://tech.meituan.com/2018/12/13/machine-learning-in-distribution-practice.html",
        source_summary="美团技术文章介绍了配送时效预估如何覆盖骑手到店、商家出餐和交付等环节，以及预计送达时间与调度的关系。",
        round_type="二面",
        question="晚高峰订单的预计送达时间越来越不准，你会怎样定位？",
        outline="先按商圈和时段比较预估误差，再分开检查出餐、到店、取餐和送达。排除埋点延迟后，观察分环节的长尾误差，最后用历史回放验证修正方案。",
    ),
    Case(
        company="腾讯", industry="互联网与软件", city="深圳",
        position="前端开发工程师（小程序方向）", status="笔试", applied_days_ago=7,
        progress="笔试窗口已开始。先复习异步交互和组件状态，预留一次真机验证。",
        focus="小程序组件开发、交互状态管理与真机性能排查。",
        source_title="腾讯 TDesign 微信小程序组件库",
        source_url="https://github.com/Tencent/tdesign-miniprogram",
        source_summary="TDesign 提供适配微信小程序的开源组件。项目示例展示了如何按页面需求引入组件并在开发者工具中预览。",
        round_type="笔试",
        question="商品列表快速切换筛选条件时，怎样防止旧请求覆盖新结果？",
        outline="每次筛选产生独立请求，取消过期请求或忽略旧响应。用可控延迟复现乱序，检查空态、加载态和列表位置是否符合预期。",
    ),
    Case(
        company="阿里云", industry="云计算", city="杭州",
        position="实时计算研发工程师", status="笔试", applied_days_ago=9,
        progress="笔试已完成，线上技术一面的通知正在智能录入里等待核对。",
        focus="有状态流处理、检查点恢复与实时作业可观测性。",
        source_title="Flink 检查点和快照超时的诊断与调优",
        source_url="https://help.aliyun.com/zh/flink/realtime-flink/use-cases/prevent-checkpoint-and-savepoint-timeout",
        source_summary="阿里云文档通过反压、检查点对齐与异步状态写入区分不同的超时原因，并给出对应的观察指标。",
        round_type="一面",
        question="Flink 作业出现反压，检查点超时，你会先看哪些指标？",
        outline="沿数据流找最先出现瓶颈的算子，对照 Barrier 对齐时长、同步与异步阶段耗时以及状态大小。定位到具体阶段后，再选择缓解反压或调整状态存储。",
    ),
    Case(
        company="字节跳动", industry="互联网与软件", city="北京",
        position="后端开发工程师（基础架构）", status="已投递", applied_days_ago=3,
        progress="保存了项目说明和可演示的 RPC 链路，待核对在线测评通知。",
        focus="云原生微服务、RPC 链路、超时控制与故障定位。",
        source_title="CloudWeGo Kitex 的 RPC 超时机制",
        source_url="https://www.cloudwego.io/docs/kitex/tutorials/service-governance/timeout/",
        source_summary="字节跳动基础架构团队开源的 CloudWeGo 包含 Kitex。公开文档分别解释了建连超时、单次 RPC 超时和上下文截止时间。",
        round_type="一面",
        question="一次用户请求串行调用两个下游服务，你会怎样分配超时预算？",
        outline="先从用户请求的总截止时间扣除本地处理预算，向下游传递剩余时间。分别统计超时、主动取消和业务错误，仅对允许重试的请求使用有限次数的重试。",
    ),
    Case(
        company="小米", industry="智能硬件与软件", city="北京",
        position="测试开发工程师（澎湃 OS）", status="offer", applied_days_ago=21,
        progress="已收到演示录用结果，待整理岗位方向、入职日期和团队沟通记录。",
        focus="跨设备协同验证、弱网稳定性和自动化回归。",
        source_title="小米 HyperConnect 跨端智联",
        source_url="https://hyperos.mi.com/continuity/abilities",
        source_summary="小米公开介绍了手机、平板、电脑等设备间的文件传输、设备管理和协同功能。",
        round_type="二面",
        question="手机向电脑传输文件时切换网络，怎样验证恢复行为？",
        outline="分别覆盖传输前、传输中和写入完成后三个时点，验证失败提示、重连后状态、文件校验及重复文件处理。记录断网时长和两端日志便于定位。",
    ),
)


def configure_demo_models(db: Session) -> None:
    for provider, model in DEMO_MODELS.items():
        save_provider(
            db, provider, api_key=f"demo-{provider}-offline", model=model,
            base_url="https://api.deepseek.com" if provider == "openai-chat" else None,
            validation_message="离线演示配置",
        )
    set_default_provider(db, DEMO_PROVIDER)
    save_role_providers(db, {"interview": "openai-chat", "planner": DEMO_PROVIDER})


def _slot(day: date, offset: int, hour: int, minute: int = 0) -> datetime:
    return datetime.combine(day + timedelta(days=offset), time(hour, minute), SHANGHAI_TZ).astimezone(timezone.utc)


def _add_intel(db: Session, application: Application, case: Case, recorded_at: datetime) -> str:
    source = SourceRecord(id="public-case", title=case.source_title, url=case.source_url,
                          text=case.source_summary, kind="web")
    topic = Fact(value=case.focus, source_ids=[source.id])
    exercise = IntelQuestion(question=case.question, category="案例推演", round_type=case.round_type,
                             answer_outline=case.outline, source_ids=[source.id])
    payload = IntelPayload(
        summary=Fact(value=f"{case.company}公开案例备考笔记", source_ids=[source.id]),
        rounds=[InterviewRound(round_type=case.round_type, focus_topics=[topic], source_ids=[source.id])],
        questions=[exercise], frequent_topics=[topic],
    )
    material = InterviewIntel(
        application=application, title=f"{case.company} · {case.source_title}备考笔记",
        round_type=case.round_type, provider=DEMO_PROVIDER, created_at=recorded_at,
        payload=payload.model_dump(mode="json"), sources=[source.model_dump(mode="json")],
    )
    db.add(material)
    db.flush()
    evidence_id = f"material-{material.id}:{source.id}"
    application.position.intel_insight = IntelInsight(
        status="已生成",
        core_questions=[{
            "question": case.question, "category": "案例推演", "round_type": case.round_type,
            "reason": "根据公开技术资料编写的模拟问题，可用于练习定位步骤和验证思路。",
            "source_ids": [evidence_id],
        }],
        preparation_items=[{
            "title": "用公开案例做一次口述练习", "detail": case.outline,
            "priority": 1, "source_ids": [evidence_id],
        }],
    ).model_dump(mode="json")
    return evidence_id


def _add_plan(
    db: Session, application: Application, profile: ResumeProfile, action: PlannerAction,
    summary: str, strength: str, created_at: datetime,
) -> PlannerSession:
    report = PlannerDraft(
        summary=summary,
        strengths=[{"name": "项目基础", "evidence": strength}],
        gaps=[{"name": "练习目标", "evidence": action.gap or action.title}],
        actions=[action],
    )
    session = PlannerSession(
        application=application, position_id_snapshot=application.position_id, provider=DEMO_PROVIDER,
        resume_snapshot=profile.resume_text, jd_snapshot=application.position.jd_text,
        available_windows=[], status="已完成", draft_payload=report.model_dump(mode="json"),
        created_at=created_at, resolved_at=created_at,
    )
    db.add(session)
    db.flush()
    return session


def _add_task(plan: PlannerSession, action: PlannerAction, scheduled_at: datetime) -> PreparationTask:
    return PreparationTask(
        planner_session=plan, application_id=plan.application_id, action_index=0,
        **action.model_dump(mode="json"),
        scheduled_at=scheduled_at, ends_at=scheduled_at + timedelta(minutes=30), estimated_minutes=30,
    )


def _add_notice(
    db: Session, application: Application, node_type: str, ends_at: datetime,
    instructions: str, now: datetime, *, scheduled_at: datetime | None = None,
) -> tuple[ParseSession, NoticeExtraction]:
    position = application.position
    company = position.company.name
    local_end = ends_at.astimezone(SHANGHAI_TZ).strftime("%m月%d日 %H:%M")
    when = f"截止时间：{local_end}"
    if scheduled_at is not None:
        when = f"时间：{scheduled_at.astimezone(SHANGHAI_TZ):%m月%d日 %H:%M}–{ends_at.astimezone(SHANGHAI_TZ):%H:%M}"
    raw_text = (
        f"【演示通知】{company}｜{position.title}\n"
        f"你好，你已进入{node_type}环节。\n{when}（北京时间）\n{instructions}"
    )
    session = ParseSession(raw_text=raw_text, provider=DEMO_PROVIDER, created_at=now)
    db.add(session)
    return session, NoticeExtraction(
        company_name=company, position_title=position.title, node_type=node_type,
        time_mode="固定时间" if scheduled_at is not None else "截止窗口",
        scheduled_at=scheduled_at, ends_at=ends_at, source="演示通知",
    )


def _add_briefing(
    db: Session, day: date, pairs: list[tuple[Case, Application]],
    task: PreparationTask, summary: str, alert: TimelineNode | None = None,
) -> None:
    analysis = BriefingAnalysis(summary=summary, items=[
        BriefingAnalysisItem(
            url=case.source_url, value="high", relation="preparation",
            reason=f"可用于复习{case.company}岗位对应的公开案例。",
            recommended_action=case.question,
        )
        for case, _ in pairs
    ])
    briefing = DailyBriefing(briefing_date=day, payload={
        "alerts": [{
            "timeline_node_id": alert.id, "title": alert.title, "scheduled_at": alert.ends_at.isoformat(),
            "time_mode": alert.time_mode, "alert_types": ["临期"],
        }] if alert is not None else [],
        "today_tasks": [{
            "task_id": task.id, "title": task.title, "scheduled_at": task.scheduled_at.isoformat(),
            "ends_at": task.ends_at.isoformat(), "application_id": task.application_id,
        }],
        "new_sources": [{
            "application_id": application.id, "company_name": case.company, "position_title": case.position,
            "title": case.source_title, "url": case.source_url, "snippet": case.source_summary,
        } for case, application in pairs],
        "search_errors": [],
        "analysis_status": "已完成",
        "analysis": analysis.model_dump(mode="json"),
    })
    db.add(briefing)
    db.add_all([
        ReportedSource(briefing=briefing, application_id=application.id, url=case.source_url, title=case.source_title)
        for case, application in pairs
    ])


def seed_demo_workspace(db: Session, now: datetime) -> list[tuple[ParseSession, NoticeExtraction]]:
    today = now.astimezone(SHANGHAI_TZ).date()
    applications: list[tuple[Case, Application]] = []
    evidence = {}
    for case in CASES:
        submitted = _slot(today, -case.applied_days_ago, 10)
        application = Application(
            position=Position(
                company=Company(name=case.company, industry=case.industry), title=case.position,
                jd_text=f"演示岗位 · {case.city}\n{case.focus}\n公开参考：{case.source_title}\n{case.source_url}",
            ),
            status=case.status, applied_at=submitted, created_at=submitted,
            note=f"演示记录 · {case.city}。{case.progress}",
        )
        db.add(application)
        applications.append((case, application))
        evidence[case.company] = _add_intel(db, application, case, _slot(today, -2, 14))

    (delivery_case, delivery), (_, frontend), (flink_case, flink), (_, rpc), (_, devices) = applications
    deadline_at = _slot(today, 0, 22)
    if deadline_at <= now:
        deadline_at = _slot(today, 1, 22)
    deadline = TimelineNode(
        application=frontend, node_type="笔试", time_mode="截止窗口", ends_at=deadline_at,
        source="演示通知", title="腾讯前端在线笔试截止",
        detail="题目围绕 TypeScript、异步状态和列表交互。开始前留出 90 分钟完整作答。",
    )
    db.add_all([
        deadline,
        TimelineNode(application=delivery, node_type="一面", status="已完成", source="演示记录",
                     title="美团配送后端一面", scheduled_at=_slot(today, -2, 15), ends_at=_slot(today, -2, 15, 45),
                     detail="复盘订单生命周期与重复事件处理，下一轮重点说明配送时效异常的定位方法。"),
        TimelineNode(application=delivery, node_type="二面", source="演示通知",
                     title="美团配送技术二面", scheduled_at=_slot(today, 2, 19), ends_at=_slot(today, 2, 19, 45),
                     detail="线上面试，准备校园配送项目的架构图与一次故障排查的复盘。"),
        TimelineNode(application=flink, node_type="笔试", status="已完成", source="演示记录",
                     title="阿里云实时计算笔试", scheduled_at=_slot(today, -3, 20), ends_at=_slot(today, -3, 21, 30),
                     detail="已提交流处理状态管理与 Java 并发题。"),
        TimelineNode(application=devices, node_type="HR面", status="已完成", source="演示记录",
                     title="小米澎湃 OS 岗位沟通", scheduled_at=_slot(today, -5, 16), ends_at=_slot(today, -5, 16, 30),
                     detail="已沟通跨端测试方向与入职时间，后续整理收到的书面信息。"),
    ])

    profile = ResumeProfile(
        resume_text="演示简历｜软件工程应届生\n"
                    "校园配送课程项目：负责订单事件记录和查询接口，用 Go、PostgreSQL 实现订单状态流转，"
                    "用历史模拟订单复盘延迟。\n"
                    "实时数据课程项目：用 Kafka 与 Flink 统计订单到店等待时长，做过消费重放与故障恢复演练。",
        file_name="软件工程应届生 · 演示简历.txt",
    )
    db.add(profile)

    delivery_source = evidence[delivery_case.company]
    delivery_action = PlannerAction(
        title="演练配送 ETA 异常定位", detail="画出订单关键时点，用一组晚高峰样本说明分段分析及回放验证。",
        gap="项目复盘只给了整体误差，需要补充分段和长尾表现。", priority=1,
        source_ids=[delivery_source], evidence=[PlannerEvidence(kind="intel", reference=delivery_source)],
    )
    delivery_plan = _add_plan(
        db, delivery, profile, delivery_action, "配送技术二面前，用个人项目串起指标、排查和验证。",
        "课程项目覆盖订单状态与延迟复盘，可复用事件时间戳解释分段误差。", _slot(today, -1, 19),
    )
    delivery_task = _add_task(delivery_plan, delivery_action, _slot(today, 0, 19, 30))
    delivery_task.answer_payload = PreparationAnswer(
        question=delivery_case.question, core_answer=delivery_case.outline,
        personalized_answer="先画出校园配送项目的事件时间线，再比较到取货点前和交付前两段的误差。",
        follow_ups=["万一模型预测误差下降了，但用户感知没有改善，你会看什么？"],
    ).model_dump(mode="json")
    db.add(delivery_task)
    db.add_all([
        IntelChatMessage(position_id=delivery.position_id, role="user", content=delivery_case.question,
                         created_at=_slot(today, -1, 19, 5)),
        IntelChatMessage(position_id=delivery.position_id, role="assistant", content=delivery_case.outline,
                         provider=DEMO_PROVIDER, source_ids=[delivery_source], created_at=_slot(today, -1, 19, 6)),
    ])

    flink_source = evidence[flink_case.company]
    flink_action = PlannerAction(
        title="复盘 Flink 检查点超时", detail="按反压、Barrier 对齐和异步快照三个维度整理排障口述。",
        gap="需要明确对齐慢与状态写入慢的区分依据。", priority=2,
        source_ids=[flink_source], evidence=[PlannerEvidence(kind="intel", reference=flink_source)],
    )
    flink_plan = _add_plan(
        db, flink, profile, flink_action, "实时计算技术一面前，复盘消费重放和检查点故障。",
        "做过 Kafka 消费重放和 Flink 任务恢复，可从实际观察的指标开始讲解。", _slot(today, -2, 19),
    )
    flink_task = _add_task(flink_plan, flink_action, _slot(today, -1, 20))
    flink_task.status = "已完成"
    flink_task.answer_payload = PreparationAnswer(
        question=flink_case.question, core_answer=flink_case.outline,
        personalized_answer="用课堂实时作业的反压演练说明如何选择一个异常算子，还原从消费积压到对齐变慢的过程。",
    ).model_dump(mode="json")
    flink_task.user_answer = "我会先查消费积压和算子繁忙度，再确认耗时来自 Barrier 对齐还是异步写入。"
    flink_task.feedback_payload = PreparationFeedback(
        strengths=["能先定位算子再区分阶段。"], gaps=["可以补充对比异常算子与其下游的对齐时长。"],
        rewrite="找到最先出现积压的算子后，比较它与下游的对齐和异步耗时，再结合状态大小确定优先检查项。",
    ).model_dump(mode="json")
    flink_task.feedback_completed_at = flink_task.ends_at
    flink_task.feedback_answer_snapshot = flink_task.user_answer
    flink_task.feedback_question_snapshot = flink_case.question
    db.add(flink_task)
    db.flush()

    _add_briefing(
        db, today, applications[:3], delivery_task,
        "演示简报：优先完成腾讯前端笔试，再做一遍美团配送时效定位的口述练习。阿里云一面通知还待确认。",
        alert=deadline,
    )
    _add_briefing(
        db, today - timedelta(days=1), applications[3:], flink_task,
        "演示简报：整理了 RPC 超时预算与跨设备弱网两个公开参考案例，并复盘了 Flink 检查点超时。",
    )

    return [
        _add_notice(db, flink, "一面", _slot(today, 4, 15, 45),
                    "请提前 10 分钟测试会议设备，并准备简要介绍一个实时作业的排障过程。",
                    now, scheduled_at=_slot(today, 4, 15)),
        _add_notice(db, rpc, "测评", _slot(today, 3, 22),
                    "本次测评包含逻辑题与代码阅读题，预计用时 50 分钟，请预留连续作答时间。", now),
    ]
