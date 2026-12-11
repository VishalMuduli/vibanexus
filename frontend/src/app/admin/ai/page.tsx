import { Card } from '@/components/ui/Card';

export default function AdminAiPage() {
  return (
    <Card className="p-6">
      <h2 className="text-base font-semibold text-navy">AI / LLM Configuration</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Provider-independent AI settings (<code className="font-mono">AI_PROVIDER</code>,{' '}
        <code className="font-mono">AI_MODEL</code>) are configured via backend environment variables
        supporting Gemini, OpenAI-compatible endpoints, Ollama, and local fallback mode.
      </p>
    </Card>
  );
}
