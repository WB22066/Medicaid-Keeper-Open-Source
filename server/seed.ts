async function seedDatabase() {
  try {
    console.log("Database seeding skipped - no demo data needed");
    
    // No demo data will be created
    console.log("✅ Database seeding completed (empty)");
  } catch (error) {
    console.error("❌ Error during database seeding:", error);
    throw error;
  }
}

export { seedDatabase };