"""Move the active OpenAI-compatible connection to the shared chat format slot."""

from sqlalchemy import text


def upgrade(connection):
    # Keep other vendor rows and their encrypted credentials for recovery.
    # The format-based settings UI only exposes the selected connection.
    connection.execute(text("""
        UPDATE llm_provider_config
        SET provider = 'openai-chat',
            model = CASE WHEN provider IN ('qwen','deepseek')
                AND model LIKE provider || '/%' THEN substr(model, length(provider) + 2)
                ELSE model END,
            base_url = COALESCE(NULLIF(base_url, ''), CASE provider
                WHEN 'deepseek' THEN 'https://api.deepseek.com'
                WHEN 'qwen' THEN 'https://dashscope.aliyuncs.com/compatible-mode/v1'
            END)
        WHERE provider = (
            SELECT provider FROM llm_provider_config
            WHERE provider IN ('openai', 'deepseek', 'qwen')
            ORDER BY enabled DESC,
                CASE WHEN provider = (SELECT default_provider FROM llm_settings WHERE id = 1)
                     THEN 0 ELSE 1 END,
                updated_at DESC, provider
            LIMIT 1
        )
        AND NOT EXISTS (SELECT 1 FROM llm_provider_config WHERE provider = 'openai-chat')
    """))
    for field in (
        "default_provider", "interview_provider", "planner_provider",
        "briefing_provider", "vision_provider",
    ):
        connection.execute(text(
            f"UPDATE llm_settings SET {field} = 'openai-chat' "
            f"WHERE {field} IN ('openai', 'deepseek', 'qwen')"
        ))
