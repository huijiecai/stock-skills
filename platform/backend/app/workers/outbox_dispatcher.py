"""交接单发送小程序：把未发布的 outbox 事件标记为已发布。

M0 的"投递"仅记录日志；M1 的 SSE / 活动投影从这里接手。
用法：
    uv run python -m app.workers.outbox_dispatcher --once   # 跑一批就退出
    uv run python -m app.workers.outbox_dispatcher          # 常驻循环
"""
import argparse
import logging
import time

import psycopg
from psycopg.rows import dict_row

from app.config import Settings

logging.basicConfig(level=logging.INFO, format="%(asctime)s I %(name)s %(message)s")
log = logging.getLogger("outbox_dispatcher")


def publish_batch(admin_dsn: str, batch_size: int = 100) -> int:
    with psycopg.connect(admin_dsn, row_factory=dict_row) as conn:
        with conn.transaction():
            rows = conn.execute(
                "SELECT id, event_type, aggregate_type FROM outbox_events "
                "WHERE published_at IS NULL ORDER BY id LIMIT %s FOR UPDATE SKIP LOCKED",
                (batch_size,),
            ).fetchall()
            if rows:
                conn.execute(
                    "UPDATE outbox_events SET published_at = now(), attempts = attempts + 1 "
                    "WHERE id = ANY(%s::uuid[])",
                    ([str(r["id"]) for r in rows],),
                )
    if rows:
        log.info("published %d event(s): %s", len(rows), [r["event_type"] for r in rows])
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="outbox 交接单发送")
    parser.add_argument("--once", action="store_true", help="跑一批就退出")
    parser.add_argument("--interval", type=float, default=1.0, help="循环间隔秒数")
    args = parser.parse_args()

    settings = Settings()
    if args.once:
        publish_batch(settings.admin_database_url)
        return
    while True:
        published = publish_batch(settings.admin_database_url)
        if published == 0:
            time.sleep(args.interval)


if __name__ == "__main__":
    main()
