"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";

import { CodeBlock } from "@/components/chat/code-block";
import { ChatMessage } from "@/types/chat";
import { cn } from "@/lib/utils";

type MessageBubbleProps = {
  message: ChatMessage;
  isStreaming?: boolean;
};

function isCodeHeavyMessage(content: string) {
  if (content.includes("```")) return true;
  const newlineCount = (content.match(/\n/g) ?? []).length;
  const codeSignals = /[{}()[\];<>]|=>|function |const |let |class /;
  return newlineCount >= 3 && codeSignals.test(content);
}

export function MessageBubble({ message, isStreaming = false }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";
  const codeHeavy = isCodeHeavyMessage(message.content);
  const imageSource = message.image
    ? `data:${message.image.mimeType};base64,${message.image.data}`
    : null;

  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      console.error("Failed to copy message");
    }
  };

  return (
    <div className={cn("flex w-full", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "min-w-0 overflow-hidden rounded-2xl px-4 py-3 break-words",
          codeHeavy ? "max-w-[96%] md:max-w-[92%]" : "max-w-[92%] md:max-w-[80%]",
          isUser && !codeHeavy ? "bg-blue-600 text-white" : "bg-white text-slate-900 dark:bg-zinc-900 dark:text-zinc-100",
          isUser && codeHeavy && "border border-slate-300 dark:border-zinc-700",
        )}
      >
        {imageSource && (
          <img
            src={imageSource}
            alt={message.image?.name ?? "Uploaded image"}
            className="mb-3 max-h-64 w-full rounded-lg object-contain"
          />
        )}
        {isUser && codeHeavy && !message.content.includes("```") ? (
          <pre className="overflow-x-auto whitespace-pre p-0 text-xs leading-6 text-slate-900 dark:text-zinc-100">
            <code>{message.content}</code>
          </pre>
        ) : (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              code({ className, children, ...props }) {
                const raw = String(children);
                const isInline = !className;

                if (isInline) {
                  return (
                    <code className="rounded bg-slate-200 px-1 py-0.5 text-slate-900 dark:bg-zinc-800 dark:text-zinc-100" {...props}>
                      {children}
                    </code>
                  );
                }

                return <CodeBlock className={className}>{raw}</CodeBlock>;
              },
              p({ children }) {
                return <p className="leading-7 [&:not(:last-child)]:mb-3">{children}</p>;
              },
              ul({ children }) {
                return <ul className="mb-3 list-disc space-y-1 pl-5">{children}</ul>;
              },
              ol({ children }) {
                return <ol className="mb-3 list-decimal space-y-1 pl-5">{children}</ol>;
              },
              li({ children }) {
                return <li className="leading-7">{children}</li>;
              },
            }}
          >
            {message.content}
          </ReactMarkdown>
        )}

        {/* Copy button at the bottom of assistant messages */}
        {isAssistant && !isStreaming && message.content.length > 0 && (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={handleCopy}
              aria-label={copied ? "Copied" : "Copy message"}
              className={cn(
                "flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-all duration-200",
                copied
                  ? "text-green-500 dark:text-green-400"
                  : "text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300",
              )}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
