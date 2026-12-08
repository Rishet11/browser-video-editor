import { expect, it, vi } from "vitest";
import type { BaseElement, EDL, Layer } from "@/lib/edl";
import { SEED_EDL } from "@/lib/seed";
import { GET, PUT } from "./route";

const prisma = vi.hoisted(() => ({
  composition: { findUnique: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma }));

it("replaces the composition with the same data on both PUTs", async () => {
  const { layers: initialLayers, ...initialFields } = SEED_EDL;
  const [firstLayer] = initialLayers;
  const replacement: EDL = {
    ...initialFields,
    name: "Edited composition",
    layers: [{ ...firstLayer, elements: firstLayer.elements.slice(0, 1) }],
  };

  let composition = { ...initialFields, updatedAt: new Date("2026-01-01T00:00:00Z") };
  let layers: Omit<Layer, "elements">[] = initialLayers.slice();
  let elements = initialLayers.flatMap((layer) => layer.elements);
  prisma.composition.findUnique.mockImplementation(() => ({
    ...composition,
    layers: layers.map((layer) => ({
      ...layer,
      elements: elements.filter((element) => element.layerId === layer.id),
    })),
  }));

  const transaction = {
    composition: {
      findUnique: prisma.composition.findUnique,
      update: ({ data }: { data: Omit<EDL, "id" | "layers"> }) => {
        composition = { ...composition, ...data };
      },
    },
    layer: {
      deleteMany: vi.fn(() => {
        layers = [];
        elements = [];
      }),
      createMany: ({ data }: { data: Omit<Layer, "elements">[] }) => layers.push(...data),
    },
    element: {
      createMany: ({ data }: { data: BaseElement[] }) => elements.push(...data),
    },
  };
  prisma.$transaction.mockImplementation((run: (tx: typeof transaction) => Promise<unknown>) =>
    run(transaction),
  );

  const url = `http://localhost/api/editor/${replacement.id}`;
  const context = { params: Promise.resolve({ id: replacement.id }) };
  const body = JSON.stringify(replacement);
  for (let attempt = 0; attempt < 2; attempt++) {
    const request = new Request(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
    });
    const response = await PUT(request, context);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(replacement);
    expect(transaction.layer.deleteMany).toHaveBeenCalledTimes(attempt + 1);
    expect(transaction.layer.deleteMany).toHaveBeenLastCalledWith({
      where: { compositionId: replacement.id },
    });

    const saved = await GET(new Request(url), context);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual(replacement);
  }
});
