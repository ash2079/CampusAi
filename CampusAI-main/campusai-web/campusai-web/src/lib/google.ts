export async function googleApi(path: string, method = "GET", body?: object) {
  const r = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("cai_token")}` },
    body: body && JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}

export async function connectGoogle(f: "gmail" | "classroom") {
  await googleApi(`/api/consents/${f}`, "PUT", { granted: true });
  window.location.href = (await googleApi(`/api/google/${f}/connect`)).url;
}