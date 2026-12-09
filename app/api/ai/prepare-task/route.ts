import { handleAssistant } from '@/lib/task-assistant-handler';

export function POST(request: Request) {
  return handleAssistant(request, 'prepare');
}
