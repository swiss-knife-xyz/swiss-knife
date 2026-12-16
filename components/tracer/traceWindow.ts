import type { TraceCall } from "@/lib/tracer/model";

export type Branch = {
  call: TraceCall;
  top: number;
  bottom: number;
  open: boolean;
  children: (Branch | LogRow)[];
};
type LogRow = { index: number; top: number; bottom: number };

export const HEADER_HEIGHT = 36;
export const LOG_HEIGHT = 30;

// Keep nested sticky headers in their original containing blocks. A branch's
// interval includes its descendants, so ancestors always intersect the window.
export function layoutTrace(
  root: TraceCall,
  collapsed: Set<string>,
  visible: Set<string> | null,
  showStaticCalls: boolean,
  failuresOnly: boolean,
  parameterHeights?: Map<string, number>
) {
  let offset = 0;
  function visit(call: TraceCall): Branch {
    const open = !!visible || !collapsed.has(call.id);
    const branch: Branch = { call, top: offset, bottom: 0, open, children: [] };
    offset += HEADER_HEIGHT;
    if (open) {
      offset += parameterHeights?.get(call.id) ?? 0;
      const logs = new Map<number | undefined, number[]>();
      if (!failuresOnly || call.error) {
        call.logs.slice(0, 50).forEach(({ position }, index) => {
          const group = logs.get(position) ?? [];
          group.push(index);
          logs.set(position, group);
        });
      }
      function appendLogs(position?: number) {
        logs.get(position)?.forEach((index) => {
          branch.children.push({
            index,
            top: offset,
            bottom: offset + LOG_HEIGHT,
          });
          offset += LOG_HEIGHT;
        });
      }
      appendLogs(0);
      call.calls.forEach((child, index) => {
        if (
          (showStaticCalls || child.type !== "STATICCALL") &&
          (!visible || visible.has(child.id))
        )
          branch.children.push(visit(child));
        appendLogs(index + 1);
      });
      appendLogs();
      if (call.logs.length > 50) offset += LOG_HEIGHT;
    }
    offset += 4;
    branch.bottom = offset;
    return branch;
  }
  return visit(root);
}

export function windowTrace(root: Branch, top: number, bottom: number) {
  const calls: TraceCall[] = [];
  function visit(branch: Branch): WindowBranch {
    calls.push(branch.call);
    const rows = branch.children;
    let first = 0;
    let end = rows.length;
    while (first < end && rows[first].bottom <= top) first++;
    while (end > first && rows[end - 1].top >= bottom) end--;
    return {
      ...branch,
      before: first ? rows[first - 1].bottom - rows[0].top : 0,
      after:
        end < rows.length ? rows[rows.length - 1].bottom - rows[end].top : 0,
      children: rows
        .slice(first, end)
        .map((row) => ("call" in row ? visit(row) : row)),
    };
  }
  return { tree: visit(root), calls };
}

export type WindowBranch = Omit<Branch, "children"> & {
  before: number;
  after: number;
  children: (WindowBranch | LogRow)[];
};
