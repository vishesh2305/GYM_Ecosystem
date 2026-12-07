import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableCell, TableRow } from "@/components/ui/table";

/** A table on a card, edge to edge. */
export function TableCard({ children }: { children: ReactNode }) {
  return (
    <Card className="py-0">
      <CardContent className="px-0">
        <Table>{children}</Table>
      </CardContent>
    </Card>
  );
}

/** One muted row across the table: "Loading…", "No … yet." */
export function EmptyRow({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={columns} className="pl-4 text-muted-foreground">
        {children}
      </TableCell>
    </TableRow>
  );
}
