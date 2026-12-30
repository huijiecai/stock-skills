"""Systems 域：修订内容的纯函数操作（结构、补丁、校验、哈希）。

修订内容用普通 dict 表达（结构见 CONTENT_SCHEMA_VERSION 对应说明），
本模块不触碰数据库与框架——纯函数，输入内容输出内容。
"""
import hashlib
import json
import secrets
import string
import re
from copy import deepcopy

from app.domain.common.errors import ValidationFailed
from app.domain.systems.errors import DownstreamReference, InvalidPatch

CODE_RE = re.compile(r"^[A-Z][A-Z0-9]{1,5}$")
OUTPUT_KEY_RE = re.compile(r"^[a-z][a-z0-9_]{1,31}$")
INPUT_KEY_RE = OUTPUT_KEY_RE
FIELD_KEY_RE = OUTPUT_KEY_RE
RULE_KEY_RE = OUTPUT_KEY_RE

CONTENT_SCHEMA_VERSION = 1
ARTIFACT_TYPES = {"document", "table", "structured", "image", "file"}
TRIGGER_TYPES = {"schedule", "event", "condition"}


def new_system_content(*, name: str, code: str, icon_key: str = "folder",
                       description: str = "", objective: str = "", applicability: str = "") -> dict:
    return {
        "name": name,
        "code": code,
        "icon_key": icon_key or "folder",
        "description": description or "",
        "objective": objective or "",
        "applicability": applicability or "",
        "materials": [],
        "stages": [],
    }


def _fail(msg: str):
    raise InvalidPatch(msg)


_STAGE_CODE_ALPHABET = string.ascii_uppercase + string.digits


def generate_short_code(existing: set[str] | None = None) -> str:
    """内部稳定标识；不再要求用户输入，生成 6 位不可重复值。"""
    used = {str(c).upper() for c in (existing or set())}
    for _ in range(64):
        code = "S" + "".join(secrets.choice(_STAGE_CODE_ALPHABET) for _ in range(5))
        if code not in used:
            return code
    raise InvalidPatch("无法生成唯一标识，请重试")


def _random_stage_code(existing: set[str]) -> str:
    return generate_short_code(existing)


def _clean_stage(stage: dict) -> dict:
    """规范化单个阶段内容并做局部校验（不含跨阶段引用）。"""
    code = (stage.get("code") or "").strip().upper()
    if not CODE_RE.match(code):
        _fail(f"阶段短码 {stage.get('code')!r} 不合法（2–6 位，大写字母开头）")
    name = (stage.get("name") or "").strip()
    if not name:
        _fail("阶段名称不能为空")
    outputs, seen_out = [], set()
    for o in stage.get("outputs") or []:
        key = (o.get("output_key") or "").strip()
        if not OUTPUT_KEY_RE.match(key):
            _fail(f"输出键 {o.get('output_key')!r} 不合法")
        if key in seen_out:
            _fail(f"输出键 {key} 重复")
        seen_out.add(key)
        artifact = o.get("artifact_type") or "document"
        if artifact not in ARTIFACT_TYPES:
            _fail(f"产物类型 {artifact!r} 不合法")
        outputs.append({"output_key": key, "name": (o.get("name") or key).strip(),
                        "artifact_type": artifact})
    triggers = []
    for t in stage.get("triggers") or []:
        tt = t.get("trigger_type")
        if tt not in TRIGGER_TYPES:
            _fail(f"触发类型 {tt!r} 不合法")
        trig = {"trigger_type": tt,
                "schedule_expression": (t.get("schedule_expression") or None),
                # 表约束要求 schedule/condition 必带时区；A股场景默认上海时区
                "timezone": (t.get("timezone")
                             or ("Asia/Shanghai" if tt in ("schedule", "condition") else None)),
                "source_stage_code": (t.get("source_stage_code") or None),
                "platform_event_key": (t.get("platform_event_key") or None),
                "condition_expression": (t.get("condition_expression") or None)}
        if tt in ("schedule", "condition") and not trig["schedule_expression"]:
            _fail("定时/条件触发必须提供执行时机")
        if tt == "event" and not (trig["source_stage_code"] or trig["platform_event_key"]):
            _fail("事件触发必须提供来源阶段或平台事件")
        if tt == "condition" and not trig["condition_expression"]:
            _fail("条件触发必须提供表达式")
        triggers.append(trig)
    fields = []
    seen_field = set()
    for f in stage.get("run_fields") or []:
        key = (f.get("field_key") or "").strip()
        if not FIELD_KEY_RE.match(key):
            _fail(f"运行前补充字段键 {f.get('field_key')!r} 不合法")
        if key in seen_field:
            _fail(f"字段键 {key} 重复")
        seen_field.add(key)
        fields.append({"field_key": key, "label": (f.get("label") or key).strip(),
                       "field_type": f.get("field_type") or "text",
                       "required": bool(f.get("required"))})
    permissions = stage.get("permissions") or {}
    buy = permissions.get("buy") or "confirm"
    sell = permissions.get("sell") or "confirm"
    if buy not in ("confirm", "auto") or sell not in ("confirm", "auto"):
        _fail("权限只能是 confirm 或 auto")
    return {
        "stage_id": stage.get("stage_id"),
        "code": code,
        "name": name,
        "icon_key": stage.get("icon_key") or "stage",
        "description": stage.get("description") or "",
        "position": int(stage.get("position") or 0),
        "strategy_text": stage.get("strategy_text") or "",
        "permissions": {"buy": buy, "sell": sell},
        "outputs": outputs,
        "triggers": triggers,
        "run_fields": fields,
        "inputs": stage.get("inputs") or [],
        "rules": stage.get("rules") or [],
    }


def validate_content(content: dict) -> dict:
    """整体校验并返回规范化内容：位置连续、跨阶段引用合法。"""
    name = (content.get("name") or "").strip()
    if not name:
        _fail("系统名称不能为空")
    code = (content.get("code") or "").strip().upper()
    if not CODE_RE.match(code):
        _fail(f"系统短码 {content.get('code')!r} 不合法")
    stages = [_clean_stage(s) for s in content.get("stages") or []]
    seen_codes = set()
    for s in stages:
        if s["code"] in seen_codes:
            _fail(f"阶段短码 {s['code']} 重复")
        seen_codes.add(s["code"])
    stages.sort(key=lambda s: s["position"] or 0)
    for i, s in enumerate(stages, start=1):
        s["position"] = i
    by_code = {s["code"]: s for s in stages}
    for s in stages:
        cleaned_inputs = []
        seen_in = set()
        for i in s["inputs"]:
            key = (i.get("input_key") or "").strip()
            if not INPUT_KEY_RE.match(key):
                _fail(f"输入键 {i.get('input_key')!r} 不合法")
            if key in seen_in:
                _fail(f"输入键 {key} 重复")
            seen_in.add(key)
            src_code = (i.get("source_stage_code") or "").strip().upper()
            src = by_code.get(src_code)
            if src is None:
                _fail(f"输入 {key} 引用了不存在的阶段 {src_code!r}")
            if src["position"] >= s["position"]:
                _fail(f"输入 {key} 只能引用排在更前面的阶段（{src_code} 在 {s['code']} 之后）")
            src_out = next((o for o in src["outputs"] if o["output_key"] == i.get("source_output_key")), None)
            if src_out is None:
                _fail(f"输入 {key} 引用了 {src_code} 不存在的输出 {i.get('source_output_key')!r}")
            cleaned_inputs.append({"input_key": key, "source_stage_code": src_code,
                                   "source_output_key": i["source_output_key"],
                                   "required": bool(i.get("required", True)),
                                   "fallback_policy": i.get("fallback_policy") or "fail"})
        s["inputs"] = cleaned_inputs
        for t in s["triggers"]:
            if t["source_stage_code"]:
                src = by_code.get(t["source_stage_code"])
                if src is None or src["position"] >= s["position"]:
                    _fail(f"事件来源阶段 {t['source_stage_code']} 必须排在 {s['code']} 之前")
    return {
        "name": name, "code": code,
        "icon_key": content.get("icon_key") or "folder",
        "description": content.get("description") or "",
        "objective": content.get("objective") or "",
        "applicability": content.get("applicability") or "",
        "materials": content.get("materials") or [],
        "stages": stages,
    }


def content_hash(content: dict) -> str:
    """规范化投影的哈希：不含 stage_id 等身份指针（阶段以短码为稳定键）、
    不含修订号/创建者/时间（后端设计 §8.2）。"""
    projection = deepcopy(content)
    for stage in projection.get("stages") or []:
        stage.pop("stage_id", None)
    canonical = json.dumps(projection, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def apply_stage_ops(content: dict, ops: list[dict]) -> dict:
    """对内容应用阶段操作（add/update/remove/reorder），返回新内容 dict。"""
    result = deepcopy(content)
    stages: list[dict] = result["stages"]
    for op in ops:
        kind = op.get("op")
        if kind == "add":
            incoming = op.get("stage", {})
            if not (incoming.get("code") or "").strip():
                incoming = {**incoming, "code": _random_stage_code(
                    {str(s.get("code", "")).upper() for s in stages}
                )}
            stage = _clean_stage({**incoming, "position": 0})
            stage["position"] = len(stages) + 1
            if op.get("position"):
                stage["position"] = int(op["position"])
            stages.append(stage)
        elif kind == "update":
            target = _find(stages, op.get("stage_id"), op.get("code"))
            merged = {**target,
                      **{k: v for k, v in op.get("fields", {}).items()
                         if k in ("name", "icon_key", "description", "strategy_text", "permissions")}}
            for list_key in ("outputs", "inputs", "triggers", "run_fields", "rules"):
                if list_key in op.get("fields", {}):
                    merged[list_key] = op["fields"][list_key]
            if "position" in op.get("fields", {}):
                merged["position"] = int(op["fields"]["position"])
            stages[stages.index(target)] = _clean_stage(merged)
        elif kind == "remove":
            target = _find(stages, op.get("stage_id"), op.get("code"))
            downstream = [s["code"] for s in stages
                          if s is not target
                          and any(i["source_stage_code"] == target["code"] for i in s["inputs"])]
            if downstream:
                raise DownstreamReference(
                    f"阶段 {target['code']} 的输出被下游引用：{', '.join(downstream)}"
                )
            stages.remove(target)
        elif kind == "reorder":
            order = [str(sid) for sid in op.get("stage_ids") or []]
            if sorted(order) != sorted(str(s["stage_id"]) for s in stages):
                _fail("reorder 的阶段列表必须与现有阶段一一对应")
            by_id = {str(s["stage_id"]): s for s in stages}
            stages[:] = [by_id[sid] for sid in order]
            # reorder 只换列表顺序不够：position 是内容排序键，必须同步，
            # 否则 validate_content 会按旧 position 排回去，保存变成 no-op。
            for index, stage in enumerate(stages, start=1):
                stage["position"] = index
        else:
            _fail(f"未知操作 {kind!r}")
    return validate_content(result)


def _find(stages: list[dict], stage_id, code) -> dict:
    for s in stages:
        if stage_id and str(s["stage_id"]) == str(stage_id):
            return s
        if not stage_id and code and s["code"] == str(code).upper():
            return s
    _fail("未找到目标阶段")
