import { z } from "zod";

// Schemas are deliberately forgiving: small local models often skip a field or
// send a number as text, and one sloppy field should not sink a whole report.
const text = (hint: string) => z.string().catch("").describe(hint);
const list = (hint: string) => z.array(z.string()).catch([]).describe(hint);
const cites = () =>
  z.array(z.coerce.number()).catch([]).describe("Numbers of the sources that support this section, for example [1, 3]");

export const ProfileSchema = z.object({
  name: text("Candidate's full name"),
  headline: text("One line professional headline"),
  summary: text("Two or three sentence professional summary"),
  yearsExperience: z.coerce.number().catch(0).describe("Total years of professional experience"),
  skills: list("Every concrete skill, tool, language or technology found in the resume"),
  experience: z
    .array(
      z.object({
        title: text("Job title"),
        company: text("Employer"),
        period: text("Dates, for example 2021 to 2024"),
        highlights: list("Key achievements and responsibilities"),
      }),
    )
    .catch([]),
  projects: z
    .array(z.object({ name: text("Project name"), description: text("What it does"), tech: list("Technologies used") }))
    .catch([]),
  education: z.array(z.object({ degree: text("Degree"), school: text("Institution"), year: text("Year") })).catch([]),
  certifications: list("Certifications"),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const JobSchema = z.object({
  title: text("Job title"),
  company: text("Hiring company name. Empty if the posting does not say."),
  location: text("Location as stated"),
  workMode: z.enum(["remote", "hybrid", "onsite", "unknown"]).catch("unknown"),
  seniority: text("Seniority level, for example Junior, Mid, Senior, Staff, Manager"),
  employmentType: text("Full-time, contract, internship and so on"),
  statedCompensation: text("Pay or benefits exactly as stated in the posting. Empty if none."),
  summary: text("Three sentence plain-language summary of the role"),
  responsibilities: list("Main responsibilities"),
  mustHave: list("Required skills and qualifications, each a short phrase"),
  niceToHave: list("Preferred or bonus skills, each a short phrase"),
  keywords: list("Important keywords an applicant tracking system would look for"),
});
export type Job = z.infer<typeof JobSchema>;

export const CompanySchema = z.object({
  overview: text("What the company does, in three or four sentences"),
  industry: text("Industry"),
  size: text("Employee count or size band"),
  founded: text("Founding year"),
  headquarters: text("Headquarters location"),
  funding: text("Funding stage, valuation, or public listing"),
  products: list("Main products or services"),
  recentNews: z.array(z.object({ headline: text("Headline"), detail: text("One sentence of detail") })).catch([]),
  sources: cites(),
});
export type CompanyBrief = z.infer<typeof CompanySchema>;

export const CultureSchema = z.object({
  summary: text("What it is like to work there, in three or four sentences"),
  positives: list("Things employees praise"),
  concerns: list("Things employees criticise"),
  workLifeBalance: text("Work-life balance signals"),
  interviewProcess: list("Known interview stages for this kind of role at this company, in order"),
  interviewDifficulty: text("How hard interviews are reported to be"),
  redFlags: list("Serious warning signs such as layoffs, lawsuits or high turnover. Empty if none found."),
  sources: cites(),
});
export type CultureBrief = z.infer<typeof CultureSchema>;

export const CompensationSchema = z.object({
  currency: text("ISO currency code such as USD, INR, EUR"),
  period: z.enum(["year", "month", "hour"]).catch("year"),
  low: z.coerce.number().catch(0).describe("Low end of total pay for this role and level. 0 if unknown."),
  mid: z.coerce.number().catch(0).describe("Typical total pay. 0 if unknown."),
  high: z.coerce.number().catch(0).describe("High end of total pay. 0 if unknown."),
  breakdown: text("Base, bonus and equity split if known"),
  benefits: list("Notable benefits"),
  confidence: z.enum(["high", "medium", "low"]).catch("low"),
  notes: text("How the estimate was derived and what limits it"),
  negotiationTips: list("Practical negotiation tips for this offer"),
  sources: cites(),
});
export type CompensationBrief = z.infer<typeof CompensationSchema>;

export const SkillSchema = z.object({
  name: text("Skill name"),
  importance: z.enum(["critical", "important", "nice"]).catch("important"),
  status: z.enum(["matched", "partial", "missing"]).catch("missing"),
  evidence: text("Where the resume shows this skill. Empty when missing."),
  note: text("One sentence on the gap or on how to present the strength"),
});
export type Skill = z.infer<typeof SkillSchema>;

export const FitSchema = z.object({
  score: z.coerce.number().catch(0).describe("Overall fit from 0 to 100"),
  verdict: text("Short verdict such as Strong match, Good match, Stretch, Long shot"),
  summary: text("Three or four sentence honest assessment"),
  strengths: list("The candidate's strongest selling points for this role"),
  risks: list("What might make a recruiter hesitate"),
  skills: z.array(SkillSchema).catch([]),
});
export type Fit = z.infer<typeof FitSchema>;

export const StudyPathSchema = z.object({
  totalWeeks: z.coerce.number().catch(0),
  hoursPerWeek: z.coerce.number().catch(8),
  overview: text("Two sentences on the strategy behind this plan"),
  weeks: z
    .array(
      z.object({
        week: z.coerce.number().catch(0),
        focus: text("Theme of the week"),
        skills: list("Skills covered"),
        goals: list("Concrete outcomes by the end of the week"),
        resources: z
          .array(
            z.object({
              title: text("Resource name"),
              type: z.enum(["course", "docs", "book", "video", "practice", "article"]).catch("article"),
              url: text("Link, only if it was given in the provided list. Otherwise empty."),
            }),
          )
          .catch([]),
        project: text("A small hands-on project that proves the skill"),
      }),
    )
    .catch([]),
});
export type StudyPath = z.infer<typeof StudyPathSchema>;

export const InterviewSchema = z.object({
  process: list("Expected interview stages in order"),
  technicalQuestions: z
    .array(
      z.object({
        question: text("Likely question"),
        why: text("Why they would ask it"),
        hint: text("How to approach a strong answer"),
      }),
    )
    .catch([]),
  behavioralQuestions: z
    .array(
      z.object({
        question: text("Likely question"),
        talkingPoint: text("A story from the candidate's own experience to use, in STAR form"),
      }),
    )
    .catch([]),
  questionsToAsk: list("Smart questions for the candidate to ask the interviewer"),
  tips: list("Specific preparation tips for this company and role"),
});
export type InterviewPrep = z.infer<typeof InterviewSchema>;

export const ResumeTipsSchema = z.object({
  keywordsToAdd: list("Keywords from the posting that are truthfully applicable but missing from the resume"),
  bulletRewrites: z
    .array(
      z.object({
        before: text("An existing resume line"),
        after: text("A stronger rewrite aimed at this job"),
        why: text("Why it is better"),
      }),
    )
    .catch([]),
  generalTips: list("Other changes to make for this application"),
});
export type ResumeTips = z.infer<typeof ResumeTipsSchema>;

export const CriticSchema = z.object({
  confidence: z.enum(["high", "medium", "low"]).catch("medium"),
  notes: list("Caveats the reader should know, such as thin sourcing or conflicting data"),
  issues: z
    .array(
      z.object({
        section: z.enum(["fit", "studyPath", "interview", "resumeTips"]).catch("fit"),
        problem: text("What is wrong"),
        fix: text("What the section's author should change"),
      }),
    )
    .catch([])
    .describe("Only real problems that need a rewrite. Empty when the report is sound."),
});
export type CriticReview = z.infer<typeof CriticSchema>;

export type Source = { id: number; url: string; title: string; snippet: string };

export type Report = {
  job: Job;
  company: CompanyBrief | null;
  culture: CultureBrief | null;
  compensation: CompensationBrief | null;
  fit: Fit;
  studyPath: StudyPath | null;
  interview: InterviewPrep | null;
  resumeTips: ResumeTips | null;
  critic: CriticReview | null;
  sources: Source[];
  /** Sections that could not be produced, with the reason. */
  problems: Record<string, string>;
  meta: { model: string; provider: string; durationMs: number; searches: number; pagesRead: number };
};

export type AgentId =
  | "orchestrator"
  | "job-analyst"
  | "resume-analyst"
  | "company-researcher"
  | "culture-researcher"
  | "compensation-researcher"
  | "gap-analyst"
  | "study-coach"
  | "interview-coach"
  | "resume-coach"
  | "critic";

export const AGENTS: { id: AgentId; name: string; role: string }[] = [
  { id: "job-analyst", name: "Job Analyst", role: "Reads the posting and extracts every requirement" },
  { id: "resume-analyst", name: "Resume Analyst", role: "Finds evidence for each skill in your resume" },
  { id: "company-researcher", name: "Company Researcher", role: "Product, size, funding and news" },
  { id: "culture-researcher", name: "Culture Researcher", role: "Reviews, work-life signals and interviews" },
  { id: "compensation-researcher", name: "Compensation Researcher", role: "Pay ranges for this role and level" },
  { id: "gap-analyst", name: "Gap Analyst", role: "Scores your fit and ranks the gaps" },
  { id: "study-coach", name: "Study Coach", role: "Builds a week-by-week learning path" },
  { id: "interview-coach", name: "Interview Coach", role: "Likely questions and talking points" },
  { id: "resume-coach", name: "Resume Coach", role: "Tailors your resume to this posting" },
  { id: "critic", name: "Critic", role: "Checks claims and sends weak sections back" },
];

export type RunEvent = {
  id: number;
  ts: number;
  agent: AgentId;
  type: "status" | "log" | "search" | "source" | "done" | "error";
  message: string;
  data?: Record<string, unknown> | null;
};

export type AnalysisSummary = {
  id: string;
  createdAt: number;
  finishedAt: number | null;
  status: "running" | "done" | "error" | "cancelled";
  title: string | null;
  company: string | null;
  fitScore: number | null;
  jobUrl: string | null;
  model: string | null;
  error: string | null;
};
