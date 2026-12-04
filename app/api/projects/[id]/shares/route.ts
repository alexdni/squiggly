import { createShareResponse, listSharesResponse, removeShareResponse } from '@/lib/server/shareRoutes';

// Who this project is shared with by email: list, add (sends the invitation) and remove.
// Authorization and limits are in lib/server/shareRoutes.ts.

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, props: Props) {
  return listSharesResponse('project', (await props.params).id);
}

export async function POST(request: Request, props: Props) {
  return createShareResponse('project', (await props.params).id, request);
}

export async function DELETE(request: Request, props: Props) {
  return removeShareResponse('project', (await props.params).id, request);
}
