import type { FastifyInstance } from "fastify";
import type { PublishedPackageIndex } from "./published-package-index.js";

export async function quizRoutes(server: FastifyInstance) {
  const packages = server.getDecorator<PublishedPackageIndex["packages"]>("publishedPackages");

  server.get("/api/v1/quizzes", (_request, reply) => {
    const summaries = Array.from(packages.values(), ({ quiz, topic, questions }) => ({
      id: quiz.id,
      title: quiz.title,
      product: topic.product,
      audience: topic.audience,
      learningGoal: topic.learningGoal,
      contentVersion: quiz.contentVersion,
      questionCount: questions.length,
    }));

    return reply.header("Cache-Control", "no-store").send(summaries);
  });

  server.get<{ Params: { quizId: string } }>("/api/v1/quizzes/:quizId", (request, reply) => {
    const quiz = packages.get(request.params.quizId);
    reply.header("Cache-Control", "no-store");

    if (!quiz) return reply.code(404).send({ error: "quiz_not_found" });
    return reply.send(quiz);
  });
}
