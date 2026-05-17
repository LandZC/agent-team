import React, { useState, useRef, useEffect } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { useStore } from "../../store";

interface Message {
  id: string;
  role: "user" | "agent";
  content: string;
  timestamp: number;
}

export function ChatView() {
  const { agents, chatAgentId, setChatAgent } = useStore();
  const agent = agents.find((a) => a.id === chatAgentId);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      role: "agent",
      content: `Hi! I'm ${agent?.name ?? "Agent"}. How can I help you?`,
      timestamp: Date.now(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim()) return;
    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: input.trim(),
      timestamp: Date.now(),
    };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setIsTyping(true);

    // Simulate agent reply
    setTimeout(() => {
      const agentMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "agent",
        content: `I understand you said: "${userMsg.content}". As ${agent?.name}, I'm processing this request. This is a simulated response — real agent integration coming soon.`,
        timestamp: Date.now(),
      };
      setMessages((m) => [...m, agentMsg]);
      setIsTyping(false);
    }, 1200);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleSend();
    }
  };

  if (!agent) {
    return (
      <div className="flex-1 flex items-center justify-center text-text-secondary">
        Agent not found
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-void">
      {/* Header */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-border bg-surface">
        <button
          onClick={() => setChatAgent(null)}
          className="flex items-center gap-2 text-text-secondary hover:text-text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          <span className="text-[14px]">Back to Task Board</span>
        </button>
        <div className="h-4 w-px bg-border" />
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              agent.status === "working" ? "agent-dot-working" : "agent-dot-idle"
            }`}
          />
          <h1 className="text-[16px] font-semibold text-text-primary">
            Direct Chat — {agent.name}
          </h1>
        </div>
        <span className="ml-auto text-[12px] text-text-disabled">{agent.role}</span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <div className="max-w-2xl mx-auto flex flex-col gap-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[80%] rounded-xl px-4 py-3 text-[14px] leading-relaxed animate-slide-up ${
                  msg.role === "user"
                    ? "bg-indigo text-white rounded-br-sm"
                    : "bg-card border border-border text-text-primary rounded-bl-sm"
                }`}
              >
                {msg.content}
                <div className="text-[11px] mt-1 opacity-60">
                  {new Date(msg.timestamp).toLocaleTimeString()}
                </div>
              </div>
            </div>
          ))}
          {isTyping && (
            <div className="flex justify-start">
              <div className="bg-card border border-border rounded-xl px-4 py-3 animate-pulse">
                <div className="flex gap-1">
                  <div className="w-1.5 h-1.5 bg-text-disabled rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                  <div className="w-1.5 h-1.5 bg-text-disabled rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                  <div className="w-1.5 h-1.5 bg-text-disabled rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                </div>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Input */}
      <div className="px-6 py-4 border-t border-border bg-surface">
        <div className="max-w-2xl mx-auto">
          <div className="flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message..."
              className="flex-1 bg-card border border-border hover:border-border-active focus:border-indigo rounded-lg px-4 py-2.5 text-[14px] text-text-primary placeholder:text-text-disabled outline-none transition-colors"
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || isTyping}
              className="flex items-center gap-2 px-4 py-2.5 bg-indigo hover:bg-indigo-dark disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg text-[14px] font-medium transition-colors"
            >
              <Send size={14} />
              Send
            </button>
          </div>
          <p className="text-[11px] text-text-disabled mt-2">Ctrl+Enter to send</p>
        </div>
      </div>
    </div>
  );
}
