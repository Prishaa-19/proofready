import { notFound } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/lib/session";
import { readReview } from "@/lib/extraction/service";
import { ReviewScreen } from "./review-screen";
export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession(); const { id } = await params; if (!z.uuid().safeParse(id).success) notFound();
  const data = await readReview(id).catch(() => null); if (!data) notFound();
  return <ReviewScreen data={data} />;
}
