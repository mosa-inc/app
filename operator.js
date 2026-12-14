// 運営者の情報（ここだけ直せば、プライバシーポリシーとデータ削除のページに入る）
window.OPERATOR = {
  name: '株式会社MOSA',
  email: 'mosa.inc.app@gmail.com'    // お問い合わせ用のメール
};
document.querySelectorAll('[data-op]').forEach(el => {
  const v = window.OPERATOR[el.dataset.op];
  if (v) el.textContent = v;
});
