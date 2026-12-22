// Shared read helpers: author names + real counts on problems/solutions,
// user lookup that handles Better Auth _id being ObjectId OR string,
// and cascade deletes. Counts are computed from the real collections —
// never stored fake numbers.
import { ObjectId } from "mongodb";

export const oid = (id) => (ObjectId.isValid(id || "") ? new ObjectId(id) : null);

// Query matching a user doc whether its _id is an ObjectId or a string.
export function userIdQuery(id) {
  const s = String(id);
  const o = oid(s);
  return o ? { $or: [{ _id: o }, { _id: s }] } : { _id: s };
}

export async function findUserById(db, id) {
  if (!id) return null;
  return db.collection("user").findOne(userIdQuery(id));
}

// $lookup stage that joins the author user doc (userId stored as string).
const authorLookup = {
  $lookup: {
    from: "user",
    let: { uid: "$userId" },
    pipeline: [
      {
        $match: {
          $expr: {
            $or: [
              { $eq: [{ $toString: "$_id" }, "$$uid"] },
            ],
          },
        },
      },
      { $project: { name: 1, username: 1, image: 1 } },
    ],
    as: "_author",
  },
};

const countLookup = (from, localField, foreignField, as, extraMatch = null) => ({
  $lookup: {
    from,
    let: { lid: `$${localField}` },
    pipeline: [
      { $match: { $expr: { $eq: [`$${foreignField}`, "$$lid"] }, ...(extraMatch || {}) } },
      { $count: "n" },
    ],
    as,
  },
});

// Problems with solutionCount, helpfulVotes, commentCount, authorName.
// sort: latest | trending | unanswered | helpful
export async function listProblems(db, match = {}, { sort = "latest", page = 1, limit = 12 } = {}) {
  const pipeline = [
    { $match: match },
    countLookup("solutions", "_id", "problemId", "_solutions"),
    countLookup("comments", "_id", "problemId", "_comments"),
    countLookup("votes", "_id", "targetId", "_votes", { targetType: "problem" }),
    authorLookup,
    {
      $addFields: {
        solutionCount: { $ifNull: [{ $arrayElemAt: ["$_solutions.n", 0] }, 0] },
        commentCount: { $ifNull: [{ $arrayElemAt: ["$_comments.n", 0] }, 0] },
        helpfulVotes: { $ifNull: [{ $arrayElemAt: ["$_votes.n", 0] }, 0] },
        authorName: { $ifNull: [{ $arrayElemAt: ["$_author.name", 0] }, "SolveAtlas user"] },
        authorUsername: { $ifNull: [{ $arrayElemAt: ["$_author.username", 0] }, ""] },
        status: { $toLower: { $ifNull: ["$status", "open"] } },
        // Trending = recent activity: votes/solutions/comments weighted,
        // decayed by age in days so old posts sink.
        _score: {
          $divide: [
            {
              $add: [
                { $multiply: [{ $ifNull: [{ $arrayElemAt: ["$_votes.n", 0] }, 0] }, 3] },
                { $multiply: [{ $ifNull: [{ $arrayElemAt: ["$_solutions.n", 0] }, 0] }, 2] },
                { $ifNull: [{ $arrayElemAt: ["$_comments.n", 0] }, 0] },
                1,
              ],
            },
            {
              $add: [
                1,
                {
                  $divide: [
                    { $max: [0, { $subtract: ["$$NOW", { $ifNull: ["$createdAt", "$$NOW"] }] }] },
                    86400000,
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  ];
  if (sort === "unanswered") pipeline.push({ $match: { solutionCount: 0 } });
  const sortStage =
    sort === "trending" ? { _score: -1, createdAt: -1 }
    : sort === "helpful" ? { helpfulVotes: -1, createdAt: -1 }
    : { createdAt: -1 };
  pipeline.push(
    { $sort: sortStage },
    {
      $facet: {
        data: [
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { _solutions: 0, _comments: 0, _votes: 0, _author: 0, _score: 0 } },
        ],
        total: [{ $count: "n" }],
      },
    }
  );
  const [result] = await db.collection("problems").aggregate(pipeline).toArray();
  const total = result?.total?.[0]?.n || 0;
  return {
    problems: result?.data || [],
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getProblemWithCounts(db, id) {
  const { problems } = await listProblems(db, { _id: oid(id) }, { limit: 1 });
  return problems[0] || null;
}

// Solutions with helpfulVotes, authorName, problemTitle.
// sort: helpful | latest
export async function listSolutions(db, match = {}, { sort = "latest", page = 1, limit = 12 } = {}) {
  const pipeline = [
    { $match: match },
    countLookup("votes", "_id", "targetId", "_votes", { targetType: "solution" }),
    authorLookup,
    {
      $lookup: {
        from: "problems",
        localField: "problemId",
        foreignField: "_id",
        pipeline: [{ $project: { title: 1, category: 1 } }],
        as: "_problem",
      },
    },
    {
      $addFields: {
        helpfulVotes: { $ifNull: [{ $arrayElemAt: ["$_votes.n", 0] }, 0] },
        authorName: { $ifNull: [{ $arrayElemAt: ["$_author.name", 0] }, "SolveAtlas user"] },
        authorUsername: { $ifNull: [{ $arrayElemAt: ["$_author.username", 0] }, ""] },
        problemTitle: { $ifNull: [{ $arrayElemAt: ["$_problem.title", 0] }, ""] },
        problemCategory: { $ifNull: [{ $arrayElemAt: ["$_problem.category", 0] }, ""] },
      },
    },
    { $sort: sort === "helpful" ? { helpfulVotes: -1, createdAt: -1 } : { createdAt: -1 } },
    {
      $facet: {
        data: [
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { _votes: 0, _author: 0, _problem: 0 } },
        ],
        total: [{ $count: "n" }],
      },
    },
  ];
  const [result] = await db.collection("solutions").aggregate(pipeline).toArray();
  const total = result?.total?.[0]?.n || 0;
  return {
    solutions: result?.data || [],
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

// Add authorName (fresh from user collection, stored name as fallback)
// and helpfulVotes to comment docs.
export async function enrichComments(db, comments) {
  if (!comments.length) return comments;
  const userIds = [...new Set(comments.map((c) => String(c.userId)))];
  const users = await db.collection("user")
    .find({ $or: userIds.flatMap((id) => { const o = oid(id); return o ? [{ _id: o }, { _id: id }] : [{ _id: id }]; }) })
    .project({ name: 1, username: 1, image: 1 })
    .toArray();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const voteCounts = await db.collection("votes").aggregate([
    { $match: { targetType: "comment", targetId: { $in: comments.map((c) => c._id) } } },
    { $group: { _id: "$targetId", n: { $sum: 1 } } },
  ]).toArray();
  const votesById = new Map(voteCounts.map((v) => [String(v._id), v.n]));
  return comments.map((c) => ({
    ...c,
    authorName: byId.get(String(c.userId))?.name || c.authorName || "SolveAtlas user",
    authorUsername: byId.get(String(c.userId))?.username || "",
    helpfulVotes: votesById.get(String(c._id)) || 0,
  }));
}

// Delete a solution and everything hanging off it.
export async function deleteSolutionCascade(db, solutionId) {
  const sid = oid(solutionId);
  if (!sid) return 0;
  const comments = await db.collection("comments").find({ solutionId: sid }).project({ _id: 1 }).toArray();
  const commentIds = comments.map((c) => c._id);
  await Promise.all([
    db.collection("comments").deleteMany({ solutionId: sid }),
    db.collection("votes").deleteMany({ targetId: { $in: [sid, ...commentIds] } }),
    db.collection("reports").deleteMany({ targetId: { $in: [sid, ...commentIds] } }),
    db.collection("savedSolutions").deleteMany({ solutionId: sid }),
  ]);
  const r = await db.collection("solutions").deleteOne({ _id: sid });
  return r.deletedCount;
}

// Delete a problem, its solutions, comments, votes, reports, saved rows.
export async function deleteProblemCascade(db, problemId) {
  const pid = oid(problemId);
  if (!pid) return 0;
  const solutions = await db.collection("solutions").find({ problemId: pid }).project({ _id: 1 }).toArray();
  const solutionIds = solutions.map((s) => s._id);
  const comments = await db.collection("comments")
    .find({ $or: [{ problemId: pid }, { solutionId: { $in: solutionIds } }] })
    .project({ _id: 1 }).toArray();
  const commentIds = comments.map((c) => c._id);
  const allTargets = [pid, ...solutionIds, ...commentIds];
  await Promise.all([
    db.collection("comments").deleteMany({ _id: { $in: commentIds } }),
    db.collection("solutions").deleteMany({ problemId: pid }),
    db.collection("votes").deleteMany({ targetId: { $in: allTargets } }),
    db.collection("reports").deleteMany({ targetId: { $in: allTargets } }),
    db.collection("savedSolutions").deleteMany({ solutionId: { $in: solutionIds } }),
  ]);
  const r = await db.collection("problems").deleteOne({ _id: pid });
  return r.deletedCount;
}
