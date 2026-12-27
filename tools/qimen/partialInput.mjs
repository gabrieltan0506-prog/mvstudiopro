// 日期或时间刚填一部分、再删空，value 可能始终为空，浏览器也未必派发 input。
export function watchPartialInput(input, refresh) {
  let incomplete = input.validity.badInput;
  const sync = () => {
    incomplete = input.validity.badInput;
  };
  input.addEventListener("input", sync);
  const check = () => {
    if (!input.isConnected || incomplete === input.validity.badInput) return;
    incomplete = input.validity.badInput;
    refresh();
  };
  input.addEventListener("keyup", check);
  input.addEventListener("blur", check);
  // 程序回填不会派发 input，恢复记录后同步控件状态。
  return sync;
}
