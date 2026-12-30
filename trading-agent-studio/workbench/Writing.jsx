import React, { useRef, useState, useEffect } from "react";
import { Heading2, List, Quote, Maximize2, Minimize2, X } from "lucide-react";

export function NewSystem({ close, submit, items }) {
  const modal = useRef(null);
  const [title, setTitle] = useState(""),
    [description, setDescription] = useState("");
  const duplicate = items.some((x) => x.c.title.trim() === title.trim());
  useEffect(() => {
    modal.current.showModal();
  }, []);
  return (
    <dialog className="newSystem" ref={modal} onCancel={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && !duplicate)
            submit(title.trim(), description.trim());
        }}
      >
        <div className="flex">
          <h2>新建交易系统</h2>
          <span />
          <button type="button" title="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <label>
          系统名称
          <input
            autoFocus
            autoComplete="off"
            placeholder="例如，主线分歧修复"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {duplicate && (
          <p role="alert">已有同名系统，请更换名称或恢复已归档的系统。</p>
        )}
        <label>
          简介 <small>选填</small>
          <textarea
            placeholder="用一句话说明想研究的交易机会"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <div className="actions">
          <button type="button" onClick={close}>
            取消
          </button>
          <button className="primary" disabled={!title.trim() || duplicate}>
            创建草稿
          </button>
        </div>
      </form>
    </dialog>
  );
}
export function Writing({ value, change }) {
  const area = useRef(null);
  const [full, expand] = useState(false),
    [preview, read] = useState(false);
  useEffect(() => {
    const escape = (e) => {
      if (e.key === "Escape") expand(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function format(prefix) {
    const t = area.current,
      start = value.lastIndexOf("\n", Math.max(-1, t.selectionStart - 1)) + 1;
    const end = value.indexOf("\n", t.selectionEnd);
    const cutoff = end < 0 ? value.length : end;
    const chunk = value
      .slice(start, cutoff)
      .split("\n")
      .map((x) =>
        x.startsWith(prefix)
          ? x.slice(prefix.length)
          : prefix + x.replace(/^(## |- |> )/, ""),
      )
      .join("\n");
    change(value.slice(0, start) + chunk + value.slice(cutoff));
    requestAnimationFrame(() => {
      t.focus();
      t.setSelectionRange(start + chunk.length, start + chunk.length);
    });
  }
  return (
    <section className={"writing " + (full ? "full" : "")}>
      <div className="flex">
        <b>交易思想</b>
        <span />
        <button onClick={() => read(!preview)}>
          {preview ? "继续编辑" : "预览"}
        </button>
        <button
          title={full ? "退出专注写作" : "专注写作"}
          onClick={() => expand(!full)}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div className="paper">
        {preview ? (
          <div className="reader">
            {value
              ? value
                  .split("\n")
                  .map((s, i) =>
                    /^#+ /.test(s) ? (
                      <h3 key={i}>{s.replace(/^#+ /, "")}</h3>
                    ) : s.startsWith("> ") ? (
                      <blockquote key={i}>{s.slice(2)}</blockquote>
                    ) : (
                      <p key={i}>{s.replace(/^- /, "• ")}</p>
                    ),
                  )
              : "尚未填写交易思想"}
          </div>
        ) : (
          <>
            <div className="flex ribbon">
              {[
                [Heading2, "小标题", "## "],
                [List, "列表", "- "],
                [Quote, "引用", "> "],
              ].map(([I, t, p]) => (
                <button key={t} title={t} onClick={() => format(p)}>
                  <I />
                </button>
              ))}
              <span />
              <small>{value.trim().length} 字</small>
            </div>
            <textarea
              aria-label="交易思想"
              id="edit-thought"
              ref={area}
              value={value}
              onChange={(e) => change(e.target.value)}
              placeholder={
                "你在等待什么样的交易机会？\n\n写下你会观察的信号，以及什么情况会让你改变判断。"
              }
            />
          </>
        )}
      </div>
    </section>
  );
}
