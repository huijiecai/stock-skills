"""验收：架构边界——违反分层的 import 让构建失败。"""
import subprocess
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]


def test_import_lint_passes():
    lint_imports = Path(sys.executable).parent / "lint-imports"
    result = subprocess.run(
        [str(lint_imports)],
        cwd=BACKEND_ROOT,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, f"import-linter 未通过：\n{result.stdout}\n{result.stderr}"
