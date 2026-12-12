// 인증 이벤트 감사 로그 (메모리 링버퍼) - SSO 동작 검증 화면에 사용
export function createAudit(limit = 12) {
  const items = [];
  return {
    add(type, user, detail) {
      const time = new Date().toLocaleTimeString('ko-KR', { hourCycle: 'h23', timeZone: 'Asia/Seoul' });
      items.unshift({ time, type, user: user || '-', detail });
      if (items.length > limit) items.length = limit;
      console.log(`[audit] ${time} ${type} ${user || '-'} ${detail}`);
    },
    list: () => items.slice(),
  };
}
