"""Immutable migration registry. Add a new numbered file for every schema change."""

from app.migrations.versions.v0001_bootstrap import upgrade as bootstrap_tables
from app.migrations.versions.v0002_legacy_schema import upgrade as adopt_legacy_schema
from app.migrations.versions.v0003_task_dispatch_metrics import upgrade as add_task_metrics
from app.migrations.versions.v0004_application_stage_history import upgrade as add_stage_history

from app.migrations.versions.v0005_practice_history import upgrade as add_practice_history

from app.migrations.versions.v0006_followup import upgrade as add_followup

from app.migrations.versions.v0007_llm_format_keys import upgrade as adopt_llm_format_keys

MIGRATIONS = (
    (1, "bootstrap_tables", bootstrap_tables),
    (2, "adopt_legacy_schema", adopt_legacy_schema),
    (3, "task_dispatch_metrics", add_task_metrics),
    (4, "application_stage_history", add_stage_history),
    (5, "practice_history", add_practice_history),
    (6, "followup", add_followup),
    (7, "llm_format_keys", adopt_llm_format_keys),
)
