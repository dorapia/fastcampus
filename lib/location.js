// 브라우저 위치 요청. 권한 창에 답이 없으면 브라우저의 timeout이 흐르지 않아 직접 시간을 잰다.
export function getPosition(geolocation, waitMs = 20_000) {
  return new Promise((resolve, reject) => {
    if (!geolocation) return reject(new Error('unsupported'));
    const timer = setTimeout(() => reject({ code: 3 }), waitMs);
    geolocation.getCurrentPosition(
      ({ coords }) => {
        clearTimeout(timer);
        resolve({ lat: coords.latitude, lng: coords.longitude });
      },
      error => {
        clearTimeout(timer);
        reject(error);
      },
      { timeout: 10_000 },
    );
  });
}

// 오류 코드: 1 권한 거부, 2 위치 확인 불가, 3 시간 초과
const MESSAGES = {
  1: '위치 권한이 거부됐어요. 브라우저와 기기 설정에서 위치를 허용하거나, 아래에서 장소를 검색해 주세요.',
  2: '현재 위치를 확인할 수 없어요. 기기의 위치 서비스가 켜져 있는지 확인하거나, 아래에서 장소를 검색해 주세요.',
  3: '위치 응답이 없어요. 권한 요청 창과 위치 설정을 확인하고 다시 누르거나, 아래에서 장소를 검색해 주세요.',
};
const UNSUPPORTED = '이 브라우저에서는 내 위치를 쓸 수 없어요. 아래에서 장소를 검색해 주세요.';

export const locationMessage = error => MESSAGES[error?.code] ?? UNSUPPORTED;
