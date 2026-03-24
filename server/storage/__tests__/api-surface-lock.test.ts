import { describe, it, expectTypeOf } from "vitest";
import type { IStorage } from "../../storage";

type ExpectedIStorage = {
  getUser(id: string): Promise<any>;
  getUserByUsername(username: string): Promise<any>;
  getUserByEmail(email: string): Promise<any>;
  getUserByPhoneNumber(phoneNumber: string): Promise<any>;
  createUser(user: any): Promise<any>;
  updateUser(id: string, updates: any): Promise<any>;
  updateMedicaidAccount(id: string, updates: any): Promise<any>;
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<boolean>;
  setPasswordResetToken(email: string, token: string, expiry: Date): Promise<boolean>;
  getUserByResetToken(token: string): Promise<any>;
  resetPasswordWithToken(token: string, newPassword: string): Promise<boolean>;
  registerUser(user: any): Promise<any>;
  authenticateUser(credentials: any): Promise<any>;
  getAllUsers(): Promise<any[]>;
  makeAdmin(userId: string): Promise<any>;
  removeAdmin(userId: string): Promise<any>;
  updateUserRole(userId: string, role: any, assignedState?: string | null): Promise<any>;
  deleteUser(userId: string): Promise<boolean>;
  setEmailVerificationToken(email: string, token: string, expiry: Date): Promise<boolean>;
  verifyEmail(token: string): Promise<any>;
  getUserByVerificationToken(token: string): Promise<any>;
  upsertUser(user: any): Promise<any>;

  createActivity(userId: string, activity: any): Promise<any>;
  getActivity(userId: string, activityId: string): Promise<any>;
  getActivityById(activityId: string): Promise<any>;
  getActivities(userId: string): Promise<any[]>;
  getActivitiesWithAttachments(userId: string): Promise<any[]>;
  getActivitiesForMonth(userId: string, year: number, month: number): Promise<any[]>;
  getActivitiesByDateRange(userId: string, startDate: Date, endDate: Date): Promise<any[]>;
  getActivitiesByMonth(userId: string, year: number, month: number): Promise<any[]>;
  getAvailableActivityMonths(userId: string): Promise<any[]>;
  updateActivity(userId: string, id: string, updates: any): Promise<any>;
  deleteActivity(userId: string, id: string): Promise<boolean>;

  createAttachment(attachment: any): Promise<any>;
  getAttachmentsByActivity(activityId: string): Promise<any[]>;
  deleteAttachment(attachmentId: string): Promise<boolean>;
  getAttachment(attachmentId: string): Promise<any>;
  updateAttachment(attachmentId: string, updates: any): Promise<any>;

  getNotificationPreferences(userId: string): Promise<any[]>;
  upsertNotificationPreferences(userId: string, preferences: any[]): Promise<void>;
  provisionStateTemplates(stateCode: string): Promise<void>;
  getTemplateForSending(stateCode: string, templateType: string, channel: string, language: string): Promise<any>;
  resetTemplateToDefault(stateCode: string, templateType: string, channel: string, language: string): Promise<any>;
  getTemplate(stateCode: string, templateType: string, channel: string, language: string): Promise<any>;
  updateTemplate(id: string, updates: any, lastModifiedBy: string): Promise<any>;
  listTemplates(stateCode?: string, templateType?: string, channel?: string): Promise<any[]>;
  deleteTemplate(id: string): Promise<boolean>;

  getAllMedicaidExemptions(): Promise<any[]>;
  getActiveMedicaidExemptions(): Promise<any[]>;
  createMedicaidExemption(exemption: any): Promise<any>;
  updateMedicaidExemption(id: string, updates: any): Promise<any>;
  deleteMedicaidExemption(id: string): Promise<boolean>;
  getMedicaidExemption(id: string): Promise<any>;
  reorderMedicaidExemptions(items: { id: string; sortOrder: number }[]): Promise<void>;
  ensureStateExemptionsExist(state: string): Promise<void>;
  getExemptionsByState(state: string): Promise<any[]>;
  resetStateExemptionsToDefaults(state: string): Promise<void>;
  getUserExemptionHistory(userId: string): Promise<any[]>;
  getUserExemptionsByMedicaidExemptionId(medicaidExemptionId: string): Promise<any[]>;
  createUserExemptionHistory(exemptionHistory: any): Promise<any>;
  updateUserExemptionHistory(id: string, updates: any): Promise<any>;
  deleteUserExemptionHistory(id: string): Promise<boolean>;
  getExemptionById(exemptionId: string): Promise<any>;
  getExemptionAttachments(exemptionId: string): Promise<any[]>;
  getExemptionAttachment(attachmentId: string): Promise<any>;
  createExemptionAttachment(attachment: any): Promise<any>;
  updateExemptionAttachmentDescription(attachmentId: string, description: string): Promise<boolean>;
  deleteExemptionAttachment(attachmentId: string): Promise<boolean>;
  getExemptionNotes(exemptionId: string): Promise<any[]>;
  getExemptionNoteById(id: string): Promise<any>;
  createExemptionNote(note: any): Promise<any>;
  updateExemptionNote(id: string, updates: any): Promise<any>;
  deleteExemptionNote(id: string): Promise<boolean>;
  markExemptionNoteAsRead(noteId: string, userId: string): Promise<boolean>;
  getUnreadNotesCount(userId: string): Promise<{ exemptionNotes: number; reviewNotes: number }>;
  getAllUserExemptions(userId?: string): Promise<any[]>;

  getEnrollees(stateFilter?: string, monthFilter?: string, requestingUserId?: string): Promise<any[]>;
  getStateFilteredExemptions(stateFilter?: string, requestingUserId?: string, page?: number, limit?: number, statusFilter?: string, exemptionTypeFilter?: string): Promise<any>;
  getStateFilteredAvailableMonths(stateFilter?: string): Promise<string[]>;
  getAvailableStates(): Promise<string[]>;
};

describe("API Surface Lock", () => {
  it("should maintain IStorage interface compatibility", () => {
    expectTypeOf<IStorage>().toMatchTypeOf<ExpectedIStorage>();
  });

  it("should have user management methods", () => {
    type UserMethods = Pick<IStorage, "getUser" | "createUser" | "updateUser" | "deleteUser">;
    expectTypeOf<UserMethods>().toHaveProperty("getUser");
    expectTypeOf<UserMethods>().toHaveProperty("createUser");
    expectTypeOf<UserMethods>().toHaveProperty("updateUser");
    expectTypeOf<UserMethods>().toHaveProperty("deleteUser");
  });

  it("should have activity management methods", () => {
    type ActivityMethods = Pick<IStorage, "createActivity" | "getActivity" | "updateActivity" | "deleteActivity">;
    expectTypeOf<ActivityMethods>().toHaveProperty("createActivity");
    expectTypeOf<ActivityMethods>().toHaveProperty("getActivity");
    expectTypeOf<ActivityMethods>().toHaveProperty("updateActivity");
    expectTypeOf<ActivityMethods>().toHaveProperty("deleteActivity");
  });

  it("should have exemption management methods", () => {
    type ExemptionMethods = Pick<IStorage, "getAllMedicaidExemptions" | "createMedicaidExemption" | "updateMedicaidExemption" | "deleteMedicaidExemption">;
    expectTypeOf<ExemptionMethods>().toHaveProperty("getAllMedicaidExemptions");
    expectTypeOf<ExemptionMethods>().toHaveProperty("createMedicaidExemption");
    expectTypeOf<ExemptionMethods>().toHaveProperty("updateMedicaidExemption");
    expectTypeOf<ExemptionMethods>().toHaveProperty("deleteMedicaidExemption");
  });

  it("should have notification template methods", () => {
    type NotificationMethods = Pick<IStorage, "getNotificationPreferences" | "provisionStateTemplates" | "getTemplateForSending">;
    expectTypeOf<NotificationMethods>().toHaveProperty("getNotificationPreferences");
    expectTypeOf<NotificationMethods>().toHaveProperty("provisionStateTemplates");
    expectTypeOf<NotificationMethods>().toHaveProperty("getTemplateForSending");
  });

  it("should have state dashboard methods", () => {
    type DashboardMethods = Pick<IStorage, "getEnrollees" | "getStateFilteredExemptions" | "getAvailableStates">;
    expectTypeOf<DashboardMethods>().toHaveProperty("getEnrollees");
    expectTypeOf<DashboardMethods>().toHaveProperty("getStateFilteredExemptions");
    expectTypeOf<DashboardMethods>().toHaveProperty("getAvailableStates");
  });
});
