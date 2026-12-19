import type { AnsweredQuestion, DraftQuizDocument, Question, UnapprovedReview } from "./draft.js";

export interface ApprovedReview {
  status: "approved";
  reviewerName: string;
  reviewedAt: string;
  contentDigest: string;
}

export type ApprovedQuestion = AnsweredQuestion & { review: ApprovedReview };

export type ReviewedQuestion = ApprovedQuestion | (Question & { review: UnapprovedReview });

export interface ReviewedQuizDocument extends Omit<DraftQuizDocument, "questions"> {
  questions: ReviewedQuestion[];
}
