export type GradingType = "descriptive" | "map";
export type Provider = "openai" | "groq";
export type Page = "setup" | "rubric" | "grading" | "results";

export interface Criterion {
  score: number;
  description: string;
}

export interface EvaluationElement {
  name: string;
  criteria: Criterion[];
  max_score: number;
}

export interface Rubric {
  name: string;
  elements: EvaluationElement[];
}

export interface StudentInput {
  id: string;
  name: string;
  studentClass: string;
  answer: string;
  image?: File;
  imageUrl?: string;
}

export interface ElementScore {
  element_name: string;
  score: number;
  max_score: number;
  reasoning: string;
}

export interface GradingResult {
  id: string;
  student_name: string;
  student_class_number: string;
  original_answer: string;
  element_scores: ElementScore[];
  total_score: number;
  total_max_score: number;
  percentage: number;
  grade_letter: string;
  grading_time_seconds: number;
  graded_at: string;
  overall_feedback: string;
  status: "success" | "failed";
  error_message: string;
}
