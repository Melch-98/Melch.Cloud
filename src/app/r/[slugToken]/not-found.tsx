export default function ReportNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0D0D0D] px-6 text-center text-white">
      <div>
        <p className="text-sm uppercase tracking-[0.16em] text-[#A39E94]">Report</p>
        <h1 className="mt-2 text-2xl font-semibold">This report link is not available.</h1>
        <p className="mt-2 text-sm text-[#A39E94]">The link may be wrong, rotated, or turned off.</p>
      </div>
    </div>
  );
}
