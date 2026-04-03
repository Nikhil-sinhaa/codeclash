// Run: npx ts-node seed.ts
// Seeds the Two Sum puzzle you already have in your UI

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const twoSum = await prisma.problem.upsert({
    where: { slug: "two-sum" },
    update: {
      title: "Two Sum",
      difficulty: "EASY",
      description: `Given an array of integers \`nums\` and an integer \`target\`, return **indices** of the two numbers such that they add up to \`target\`.\n\nYou may assume that each input would have **exactly one solution**, and you may not use the same element twice.`,
      constraints: `2 <= nums.length <= 10^4\n-10^9 <= nums[i] <= 10^9\n-10^9 <= target <= 10^9`,
      examples: [
        { input: "nums = [2,7,11,15], target = 9", output: "[0,1]", explanation: "nums[0] + nums[1] = 9" },
        { input: "nums = [3,2,4], target = 6", output: "[1,2]", explanation: "nums[1] + nums[2] = 6" },
      ],
      timeLimitMs: 300000,
      memoryLimitMb: 256,
      tags: ["array", "hash-table"],
    },
    create: {
      slug: "two-sum",
      title: "Two Sum",
      difficulty: "EASY",
      description: `Given an array of integers \`nums\` and an integer \`target\`, return **indices** of the two numbers such that they add up to \`target\`.\n\nYou may assume that each input would have **exactly one solution**, and you may not use the same element twice.`,
      constraints: `2 <= nums.length <= 10^4\n-10^9 <= nums[i] <= 10^9\n-10^9 <= target <= 10^9`,
      examples: [
        { input: "nums = [2,7,11,15], target = 9", output: "[0,1]", explanation: "nums[0] + nums[1] = 9" },
        { input: "nums = [3,2,4], target = 6", output: "[1,2]", explanation: "nums[1] + nums[2] = 6" },
      ],
      timeLimitMs: 300000,
      memoryLimitMb: 256,
      tags: ["array", "hash-table"],
    },
  });

  // Create test cases for Two Sum
  const testCases = [
    { input: "[2,7,11,15]\n9", expectedOutput: "[0,1]", isHidden: false },
    { input: "[3,2,4]\n6", expectedOutput: "[1,2]", isHidden: false },
    { input: "[3,3]\n6", expectedOutput: "[0,1]", isHidden: false },
    { input: "[1,5,3,2,9]\n11", expectedOutput: "[1,4]", isHidden: true },
    { input: "[-1,-2,-3,-4,-5]\n-8", expectedOutput: "[2,4]", isHidden: true },
  ];

  for (const tc of testCases) {
    await prisma.testCase.upsert({
      where: {
        problemId_input: {
          problemId: twoSum.id,
          input: tc.input,
        },
      },
      update: tc,
      create: {
        ...tc,
        problemId: twoSum.id,
      },
    });
  }

  console.log("Seeded Two Sum problem:", twoSum.id);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
