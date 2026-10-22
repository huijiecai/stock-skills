"""应用角色连接池（受 RLS 约束）。管理连接（迁移/维护）不走这里。"""
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


def create_app_pool(app_dsn: str) -> ConnectionPool:
    return ConnectionPool(
        app_dsn,
        min_size=1,
        max_size=4,
        kwargs={"row_factory": dict_row},
        open=True,
    )
