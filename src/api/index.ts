import * as mockData from './mock/data';

function endpoint<K extends keyof typeof mockData>(key: K, delay: number) {
  const demo = async () => {
    await new Promise(resolve => setTimeout(resolve, delay));
    return { code: 200, data: mockData[key], message: 'success' };
  };
  return Object.assign(demo, { key });
}

export const getServiceItemRanking = endpoint('serviceItemRanking', 110);
export const getPerformanceTrend = endpoint('performanceTrend', 120);
export const getAgeDistribution = endpoint('ageDistributionData', 150);
export const getWeeklyFlow = endpoint('weeklyFlowData', 120);
export const getVisitStatistics = endpoint('visitStatistics', 100);
export const getAnnouncement = endpoint('announcement', 80);
export const getServiceRecords = endpoint('serviceRecords', 130);
export const getWindowUsage = endpoint('windowUsageData', 140);
export const getStaffData = endpoint('staffData', 110);
export const getDailyServiceStats = endpoint('dailyServiceStats', 90);
export const getAppointmentSlots = endpoint('appointmentSlots', 100);
export const getQueueData = endpoint('queueData', 80);
export const getWindowMatrix = endpoint('windowMatrix', 80);
export const getEfficiencyStats = endpoint('efficiencyStats', 90);
export const getOverdueItems = endpoint('overdueItems', 90);
export const getSatisfactionStats = endpoint('satisfactionStats', 90);
export const getStaffPerformance = endpoint('staffPerformance', 100);
export const getSiteData = endpoint('siteData', 100);
export const getSiteDetails = endpoint('siteDetails', 80);
export const getWindowDetails = endpoint('windowDetails', 80);
export const getResidenceDistribution = endpoint('residenceDistribution', 100);
export const getDiversionStats = endpoint('diversionStats', 80);
export const getDeviceStats = endpoint('deviceStats', 80);

export type AgeDistributionItem = typeof mockData.ageDistributionData[number];
export type WeeklyFlowItem = typeof mockData.weeklyFlowData[number];
export type ServiceRecord = typeof mockData.serviceRecords[number];
export type WindowUsageItem = typeof mockData.windowUsageData[number];
export type StaffDataItem = typeof mockData.staffData[number];
export type DailyServiceStats = typeof mockData.dailyServiceStats;
export type VisitStatistics = typeof mockData.visitStatistics;
export type QueueItem = typeof mockData.queueData[number];
export type WindowMatrixItem = typeof mockData.windowMatrix[number];
export type EfficiencyStats = typeof mockData.efficiencyStats;
export type OverdueRecord = typeof mockData.overdueItems[number];
export type SatisfactionStats = typeof mockData.satisfactionStats;
export type StaffPerformanceItem = typeof mockData.staffPerformance[number];
export type SiteItem = typeof mockData.siteData[number];
export type ResidenceItem = typeof mockData.residenceDistribution[number];
export type DiversionStats = typeof mockData.diversionStats;
export type DeviceStats = typeof mockData.deviceStats;
export type SiteDetails = typeof mockData.siteDetails;
export type WindowDetailItem = typeof mockData.windowDetails[number];
export type ServiceItemRankingItem = typeof mockData.serviceItemRanking[number];
export type PerformanceTrendItem = typeof mockData.performanceTrend[number];
