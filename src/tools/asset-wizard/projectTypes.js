import { BriefcaseBusiness, CalendarDays, Gem, GraduationCap, LayoutDashboard, Smartphone, Sparkles, Store } from 'lucide-react';

export const PROJECT_TYPE_OPTIONS = [
  ['SaaS 产品', '产品页面、后台和增长模块', LayoutDashboard],
  ['作品集', '展示案例与个人作品', BriefcaseBusiness],
  ['电商品牌', '商品、活动与品牌内容', Store],
  ['移动应用', '手机端流程与交互原型', Smartphone],
  ['创意工作室', '实验页面与互动装置', Sparkles],
  ['活动策划', '活动介绍、日程与报名体验', CalendarDays],
  ['教育科技', '课程目录、学习进度与练习页面', GraduationCap],
  ['其他', '自定义页面与组件组合', Gem]
];

export function projectTypeOptions(currentType) {
  if (typeof currentType !== 'string' || !currentType.trim() || PROJECT_TYPE_OPTIONS.some(([value]) => value === currentType)) {
    return PROJECT_TYPE_OPTIONS;
  }
  return [...PROJECT_TYPE_OPTIONS, [currentType, '沿用项目已保存的类型', Gem]];
}
