// Friendly names for the generated OpenAPI schema types.
import type { components } from "./schema";

type S = components["schemas"];

export type Space = S["SpaceOut"];
export type SpaceColor = Space["color"];
export type Department = S["DepartmentOut"];
export type Task = S["TaskOut"];
export type TaskDetail = S["TaskDetailOut"];
export type TaskStatus = Task["status"];
export type Priority = Task["priority"];
export type Step = S["StepOut"];
export type StepMutation = S["StepMutationOut"];
export type Recurrence = S["RecurrenceOut"];
export type RecurrenceIn = S["RecurrenceIn"];
export type Agenda = S["AgendaOut"];
export type DayOverview = S["DayOverview"];
export type Pin = S["PinOut"];
export type RoutineItem = S["RoutineItem"];
export type AgendaBirthday = S["AgendaBirthdayOut"];
export type EventItem = S["EventOut"];
export type Idea = S["IdeaOut"];
export type PersonCard = S["PersonCard"];
export type Person = S["PersonOut"];
export type ContactLog = S["ContactLogOut"];
export type TagEntry = S["TagEntry"];
export type TagKind = TagEntry["kind"];
export type FamilyEntry = S["FamilyEntry"];
export type Dashboard = S["DashboardOut"];
export type DueItem = S["DueItem"];
export type WaitingItem = S["WaitingItem"];
export type UpcomingBirthday = S["UpcomingBirthday"];
export type SpaceSummary = S["SpaceSummary"];
export type SearchResults = S["SearchOut"];
export type SearchHit = S["SearchHit"];
export type Meta = S["MetaOut"];
