// Only ordinary JSON values from these fields reach a component. JSX, event handlers, URLs,
// DOM IDs, arbitrary styles and executable names are not editable project data.
const txt = (key,label,initial) => ({key,label,type:'text',initial});
const num = (key,label,initial,min,max,step=1) => ({key,label,type:'number',initial,min,max,step});
const bool = (key,label,initial) => ({key,label,type:'boolean',initial});
const choice = (key,label,initial,options) => ({key,label,type:'select',initial,options});
const tone = (key,label,initial) => ({key,label,type:'color',initial});
const colors = (key,label,initial) => ({key,label,type:'palette',initial});
const label = initial => txt('children','显示文字',initial);
const allRoles = ['heading','search','subscribe','card','button','background','control','status'];
const component = (sourceId, role, description, fields) => ({ sourceId, kind: 'component', roles: [role], description, fields });
const motion = (sourceId, description, fields, fixed) => ({ sourceId, kind: 'animation', roles: allRoles, description, fields, fixed });
export const curatedAdapters = [
  component('TextAnimations/GradientText','heading','在文字内部绘制渐变；试试改变配色或渐变方向。',[
    label('让想法成形'),colors('colors','渐变色',['#89a5ff','#e4a1ff','#74efce']),choice('variant','渐变模式','flow',['linear','flow','conic']),num('animationSpeed','周期（秒）',8,0.2,30,0.2),num('glow','光晕',0.25,0,1,0.05),bool('showBorder','显示边框',false),bool('followPointer','跟随指针',false)]),
  component('TextAnimations/ShinyText','heading','让一道高光扫过标题，可切换为悬停时才播放。',[
    txt('text','标题文字','灵感正在发生'),tone('color','底色','#a0a9c4'),tone('shineColor','高光','#ffffff'),num('speed','周期（秒）',2,0.2,10,0.1),choice('trigger','触发','loop',['loop','hover','view'])]),
  component('Components/SpotlightCard','card','把指针移到卡片上，查看聚光和边缘反射。',[
    label('设计手记 · 01'),tone('spotlightColor','光色','#a4acff'),num('intensity','强度',0.32,0,1,0.01),choice('theme','主题','dark',['dark','light']),choice('shape','光形','circle',['circle','beam']),bool('ambient','环境光',true),bool('flare','按压闪光',true)]),
  component('Animations/StarBorder','button','沿按钮边缘运行的星轨。',[
    label('开始探索'),tone('color','星光','#bec6ff'),num('duration','周期（秒）',4,0.3,12,0.1),num('stars','星数',2,1,6),bool('sparkle','粒子',true)]),
  component('Micro/HoldButton','button','按住直到填充完成，再松开查看反馈。',[
    label('按住确认'),txt('doneLabel','完成文字','已确认'),num('holdTime','长按（毫秒）',1000,200,4000,50),tone('fillColor','填充色','#7066ef'),bool('wave','波浪',true)]),
  component('TextAnimations/BlurText','heading','文字从模糊中出现，支持逐字和逐词播放。',[
    txt('text','标题文字','与灵感相遇'),choice('animateBy','拆分单位','letters',['words','letters']),choice('trigger','触发','load',['load','view','click','hover']),num('delay','间隔（毫秒）',80,0,400,5),num('blur','模糊量',10,0,40)]),
  component('Micro/SquishSwitch','control','可实际切换的弹性开关。',[
    txt('label','开关标签','动态反馈'),bool('defaultChecked','初始开启',false),tone('trackOnColor','开启颜色','#85cbb5'),num('stretch','拉伸',36,0,60)]),
  component('Micro/StatusMark','status','通过图形与文字显示任务状态。',[
    txt('label','状态文字','生成预览'),choice('status','状态','running',['pending','running','done','failed']),num('size','尺寸',24,12,72),tone('doneColor','完成颜色','#6de2b4')]),
  component('Backgrounds/Aurora','background','真实 WebGL 极光背景；预载代码不创建绘图上下文。',[
    colors('colorStops','色标',['#6258ff','#5cf1aa','#7272ff']),num('speed','速度',1,0,3,0.1),num('amplitude','振幅',1,0,3,0.1),num('layers','层数',1,1,3),bool('mouseInteraction','跟随指针',true),bool('paused','暂停',false)]),
  motion('Animations/FadeContent','平滑显现，支持聚焦和显影效果。',[
    choice('effect','效果','fade',['fade','focus','develop','mist','dissolve','pixel']),num('duration','时长（秒）',1,0.1,5,0.1),num('delay','延迟（秒）',0,0,3,0.1),bool('blur','模糊',false)],{trigger:'mount'}),
  motion('Animations/Magnet','靠近内容时产生磁吸位移。',[
    num('magnetStrength','磁吸强度',2,0.1,8,0.1),num('maxOffset','最大偏移',14,0,80),choice('axis','移动方向','both',['both','x','y']),num('tilt','倾斜',3,0,20,0.5)]),
  motion('Animations/ClickSpark','点击内容查看火花反馈。',[
    tone('sparkColor','火花色','#b0a5ff'),num('sparkCount','火花数量',8,1,24),num('duration','持续（毫秒）',500,100,1600,50),bool('ring','光环',false)]),
  motion('Animations/AnimatedContent','让内容从指定方向进入。',[
    choice('direction','方向','vertical',['vertical','horizontal']),num('distance','距离',60,0,180),num('duration','时长（秒）',0.8,0.1,4,0.1),bool('reverse','反向',false)],{trigger:'mount'})
];
