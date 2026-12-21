import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { StreamGrid } from "@/components/StreamCard";
import { q } from "@/lib/db";
import { liveStreams } from "@/lib/queries";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Following", robots: { index: false } };

export default async function FollowingPage() {
  const v = await getViewer();
  if (!v?.profile) redirect("/signin?next=/following");
  const [live, all] = await Promise.all([
    liveStreams({ followerId: v.userId }),
    q<{ handle: string; display_name: string; avatar_url: string | null }>(
      `select p.handle, p.display_name, p.avatar_url from follows f join profiles p on p.user_id = f.creator_id
       where f.follower_id = $1 order by f.created_at desc limit 100`,
      [v.userId],
    ),
  ]);
  return (
    <>
      <h1 className="mb-4 text-2xl font-extrabold">Following</h1>
      <StreamGrid streams={live} empty="None of the creators you follow are live right now." />
      {all.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-bold">All creators you follow</h2>
          <ul className="flex flex-wrap gap-3">
            {all.map((c) => (
              <li key={c.handle}>
                <Link href={`/c/${c.handle}`} className="card flex items-center gap-2 px-3 py-2 hover:border-ember">
                  <Avatar src={c.avatar_url} name={c.display_name} size={28} />
                  <span className="text-sm">{c.display_name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
