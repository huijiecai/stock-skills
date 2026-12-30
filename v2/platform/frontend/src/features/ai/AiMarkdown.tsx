import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** 对话正文按 Markdown 渲染；GFM 支持列表、表格、代码块与链接。 */
export function AiMarkdown({ text }: { text: string }) {
  return (
    <div className="ai-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>
          ),
          code: ({ className, children }) => (
            <code className={className}>{children}</code>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}
